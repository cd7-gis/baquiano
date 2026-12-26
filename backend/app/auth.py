from __future__ import annotations

import base64
import hashlib
import hmac
import os
import time
from collections import defaultdict, deque
from dataclasses import dataclass


@dataclass(frozen=True)
class User:
    id: str
    email: str
    role: str
    is_active: bool


class AuthNotEnabled(RuntimeError):
    """Autenticación no habilitada en este despliegue."""


class AuthNotConfigured(RuntimeError):
    """Falta configuración requerida (BAQUIANO_AUTH_SECRET)."""


class AuthConfigurationError(RuntimeError):
    """La configuración de autenticación es insegura o incompleta."""


class InvalidCredentials(RuntimeError):
    """Credenciales inválidas."""


class InvalidToken(RuntimeError):
    """Token inválido o expirado."""


_MIN_SECRET_LENGTH = 16
_DEFAULT_SECRET_PATTERNS = ("changeme", "secret", "password", "baquiano-secret", "default")


def is_auth_enabled() -> bool:
    return os.environ.get("BAQUIANO_AUTH_ENABLED", "false").strip().lower() in {"1", "true", "yes"}


def _raw_secret() -> str:
    return os.environ.get("BAQUIANO_AUTH_SECRET", "").strip()


def _require_secret() -> str:
    secret = _raw_secret()
    if not secret:
        raise AuthNotConfigured("BAQUIANO_AUTH_SECRET no configurado")
    return secret


def validate_auth_configuration() -> None:
    """Valida que la configuración de autenticación sea segura cuando está habilitada.

    Lanza AuthConfigurationError si hay problemas: secreto ausente, demasiado
    corto, coincidente con valores por defecto, o TTL inválido.
    No registra el secreto ni derivados.
    """
    if not is_auth_enabled():
        return

    secret = _raw_secret()
    if not secret:
        raise AuthConfigurationError("BAQUIANO_AUTH_ENABLED=true requiere BAQUIANO_AUTH_SECRET")
    if len(secret) < _MIN_SECRET_LENGTH:
        raise AuthConfigurationError(
            f"BAQUIANO_AUTH_SECRET debe tener al menos {_MIN_SECRET_LENGTH} caracteres"
        )
    lowered = secret.lower()
    for pattern in _DEFAULT_SECRET_PATTERNS:
        if pattern in lowered:
            raise AuthConfigurationError(
                f"BAQUIANO_AUTH_SECRET no debe contener '{pattern}' (valor por defecto inseguro)"
            )

    try:
        ttl = int(os.environ.get("BAQUIANO_AUTH_ACCESS_TTL_SECONDS", "900"))
    except ValueError:
        raise AuthConfigurationError("BAQUIANO_AUTH_ACCESS_TTL_SECONDS debe ser un entero")
    if ttl < 60:
        raise AuthConfigurationError("BAQUIANO_AUTH_ACCESS_TTL_SECONDS debe ser al menos 60")


def hash_password(password: str) -> str:
    """Hashea una contraseña con PBKDF2-HMAC-SHA256 y sal criptográfica aleatoria."""
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 100_000)
    return base64.b64encode(salt + digest).decode("ascii")


def verify_password(password: str, stored: str) -> bool:
    """Verifica una contraseña contra su hash PBKDF2 almacenado (comparación en tiempo constante)."""
    try:
        raw = base64.b64decode(stored)
        if len(raw) < 17:
            return False
        salt = raw[:16]
        digest = raw[16:]
    except Exception:
        return False
    expected = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 100_000)
    return hmac.compare_digest(digest, expected)


def validate_password_strength(password: str) -> list[str]:
    """Devuelve una lista de errores de fortaleza de contraseña (vacía si es válida)."""
    errors: list[str] = []
    if len(password) < 8:
        errors.append("La contraseña debe tener al menos 8 caracteres.")
    if not any(c.isupper() for c in password):
        errors.append("La contraseña debe incluir al menos una mayúscula.")
    if not any(c.islower() for c in password):
        errors.append("La contraseña debe incluir al menos una minúscula.")
    if not any(c.isdigit() for c in password):
        errors.append("La contraseña debe incluir al menos un dígito.")
    return errors


def _ttl_seconds() -> int:
    try:
        return max(60, int(os.environ.get("BAQUIANO_AUTH_ACCESS_TTL_SECONDS", "900")))
    except ValueError:
        return 900


def issue_token(user_id: str) -> str:
    """Emite un token firmado con HMAC-SHA256. Requiere auth habilitada y secreto configurado."""
    if not is_auth_enabled():
        raise AuthNotEnabled("Autenticación deshabilitada: BAQUIANO_AUTH_ENABLED no está activo")
    secret = _require_secret()
    expiry = int(time.time()) + _ttl_seconds()
    payload = f"{user_id}:{expiry}"
    signature = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    token_body = f"{payload}:{signature}"
    return base64.urlsafe_b64encode(token_body.encode("utf-8")).decode("ascii").rstrip("=")


def verify_token(token: str) -> str:
    """Verifica un token firmado y devuelve el user_id. Lanza InvalidToken si no es válido."""
    if not is_auth_enabled():
        raise AuthNotEnabled("Autenticación deshabilitada: BAQUIANO_AUTH_ENABLED no está activo")
    secret = _require_secret()
    try:
        padding = "=" * (-len(token) % 4)
        raw = base64.urlsafe_b64decode(token + padding).decode("utf-8")
        parts = raw.split(":")
        if len(parts) != 3:
            raise InvalidToken("formato de token inválido")
        user_id, expiry_str, signature = parts
        expiry = int(expiry_str)
        if int(time.time()) > expiry:
            raise InvalidToken("token expirado")
        payload = f"{user_id}:{expiry_str}"
        expected = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            raise InvalidToken("firma de token inválida")
        return user_id
    except InvalidToken:
        raise
    except Exception:
        raise InvalidToken("token inválido")


# ── Rate limiting de intentos de login ───────────────────────────────

_login_attempts: dict[str, deque[float]] = defaultdict(deque)
_login_window_seconds = 300.0
_login_max_attempts = 5


def _login_rate_limit(key: str) -> bool:
    """Devuelve True si la clave está bloqueada por exceso de intentos de login."""
    now = time.monotonic()
    recent = _login_attempts[key]
    while recent and now - recent[0] >= _login_window_seconds:
        recent.popleft()
    return len(recent) >= _login_max_attempts


def record_login_attempt(key: str, success: bool) -> None:
    """Registra un intento de login (fallido o exitoso) para rate limiting."""
    now = time.monotonic()
    recent = _login_attempts[key]
    while recent and now - recent[0] >= _login_window_seconds:
        recent.popleft()
    if not success:
        recent.append(now)
