from __future__ import annotations

import base64
import json
import os
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .auth import (
    AuthConfigurationError,
    InvalidToken,
    User,
    is_auth_enabled,
    issue_token,
    record_login_attempt,
    validate_auth_configuration,
    verify_password,
    verify_token,
    _login_rate_limit,
)
from .repository import ReportRepository, StoredReport
from .ai_routes import router as ai_router


REPORT_TYPES = {
    "LANDSLIDE",
    "FALLEN_TREE",
    "FLOODING",
    "DAMAGED_BRIDGE",
    "BLOCKED_PATH",
    "ROAD_DAMAGE",
    "ANIMAL_ON_PATH",
    "OTHER",
}


class ReportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    type: str
    description: str | None = Field(default=None, max_length=500)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    createdAt: datetime
    source: Literal["COMMUNITY_REPORT"]
    animalContext: Literal["LOOSE_ANIMAL", "RISK_BEHAVIOR", "TEMPORARY_CROSSING", "OTHER"] | None = None
    animalKind: str | None = Field(default=None, max_length=40)

    @field_validator("type")
    @classmethod
    def valid_type(cls, value: str) -> str:
        if value not in REPORT_TYPES:
            raise ValueError("tipo de reporte no permitido")
        return value

    @field_validator("createdAt")
    @classmethod
    def utc_datetime(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("createdAt debe incluir zona horaria")
        return value.astimezone(timezone.utc)

    @field_validator("animalKind", mode="before")
    @classmethod
    def normalize_animal_kind(cls, value: object) -> object:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("animalKind debe ser texto")
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_animal_fields(self) -> "ReportCreate":
        if self.type == "ANIMAL_ON_PATH" and self.animalContext is None:
            raise ValueError("animalContext es obligatorio para ANIMAL_ON_PATH")
        if self.type != "ANIMAL_ON_PATH" and (
            self.animalContext is not None or self.animalKind is not None
        ):
            raise ValueError("los campos animales solo aplican a ANIMAL_ON_PATH")
        return self


class ReportResponse(BaseModel):
    id: UUID
    type: str
    description: str | None
    latitude: float
    longitude: float
    createdAt: str
    source: Literal["COMMUNITY_REPORT"]
    verificationStatus: Literal["UNVERIFIED"]
    syncStatus: Literal["SYNCED"]
    serverReceivedAt: str
    animalContext: Literal["LOOSE_ANIMAL", "RISK_BEHAVIOR", "TEMPORARY_CROSSING", "OTHER"] | None = None
    animalKind: str | None = None
    owner_id: str | None = None


class ReportPage(BaseModel):
    items: list[ReportResponse]
    nextCursor: str | None


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    storage: Literal["sqlite"]


def get_repository() -> ReportRepository:
    return app.state.repository


def encode_cursor(report: StoredReport) -> str:
    raw = json.dumps([report.server_received_at, report.id], separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(value: str | None) -> tuple[str, str] | None:
    if not value:
        return None
    try:
        padding = "=" * (-len(value) % 4)
        received, report_id = json.loads(base64.urlsafe_b64decode(value + padding))
        UUID(report_id)
        datetime.fromisoformat(received.replace("Z", "+00:00"))
        return str(received), str(report_id)
    except (ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(status_code=400, detail="cursor inválido")


def parse_bbox(value: str | None) -> tuple[float, float, float, float] | None:
    if not value:
        return None
    try:
        south, west, north, east = (float(part.strip()) for part in value.split(","))
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="bbox debe ser south,west,north,east")
    if not (-90 <= south <= north <= 90 and -180 <= west <= east <= 180):
        raise HTTPException(status_code=400, detail="bbox fuera de rango")
    return south, west, north, east


def to_response(report: StoredReport) -> ReportResponse:
    return ReportResponse(
        id=UUID(report.id),
        type=report.type,
        description=report.description,
        latitude=report.latitude,
        longitude=report.longitude,
        createdAt=report.created_at,
        source="COMMUNITY_REPORT",
        verificationStatus=report.verification_status,  # type: ignore[arg-type]
        syncStatus="SYNCED",
        serverReceivedAt=report.server_received_at,
        animalContext=report.animal_context,
        animalKind=report.animal_kind,
        owner_id=report.owner_id,
    )


_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    repository: Annotated[ReportRepository, Depends(get_repository)] = None,
) -> User | None:
    """Devuelve el usuario autenticado o None cuando la auth está deshabilitada.

    Cuando BAQUIANO_AUTH_ENABLED=true, requiere un token válido y un usuario activo.
    Cuando está falso, devuelve None (modo prototipo, comportamiento actual).
    """
    if not is_auth_enabled():
        return None
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="token de acceso requerido",
        )
    from .auth import verify_token

    try:
        user_id = verify_token(credentials.credentials)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="token inválido o expirado",
        )
    user = repository.get_user_by_id(user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="usuario no encontrado o inactivo",
        )
    return user


def require_auth(current_user: User | None = Depends(get_current_user)) -> User | None:
    """Exige autenticación solo cuando BAQUIANO_AUTH_ENABLED=true.

    Devuelve None cuando auth está deshabilitado (modo prototipo).
    """
    if is_auth_enabled() and current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="autenticación requerida",
        )
    return current_user


app = FastAPI(title="BAQUIANO Community API", version="0.1.0")
app.state.repository = ReportRepository()
app.include_router(ai_router)

# Roles con permiso global sobre reportes (moderación/admin). Decisión de negocio.
GLOBAL_REPORT_ROLES = {"community_moderator", "admin"}


def _has_global_report_permission(user: User | None) -> bool:
    return user is not None and user.role in GLOBAL_REPORT_ROLES


# Validar configuración de seguridad al arranque solo cuando auth está habilitada.
# No registrar secretos ni derivados.
if is_auth_enabled():
    try:
        validate_auth_configuration()
    except AuthConfigurationError as exc:
        # Fallar en arranque si la configuración de auth es insegura.
        raise RuntimeError(f"Configuración de autenticación inválida: {exc}") from exc

def _parse_cors_origins() -> list[str]:
    raw = os.environ.get(
        "BAQUIANO_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173",
    )
    origins: list[str] = []
    for origin in raw.split(","):
        value = origin.strip()
        if not value or value == "*":
            # Wildcard/empty origins are rejected: CORS is not authentication.
            continue
        origins.append(value)
    return origins


origins = _parse_cors_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Idempotency-Key", "Authorization"],
)

_rate_limit_window_seconds = 60.0
_rate_limit_per_minute = int(os.environ.get("BAQUIANO_RATE_LIMIT_PER_MINUTE", "60"))
_request_times: dict[str, deque[float]] = defaultdict(deque)
_ai_rate_limit_window_seconds = 60.0
_ai_rate_limit_per_minute = max(1, int(os.environ.get("BAQUIANO_AI_RATE_LIMIT_PER_MINUTE", "8")))
_ai_request_times: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def request_size_limit(request: Request, call_next):
    content_length = request.headers.get("content-length")
    try:
        if content_length and int(content_length) > 16_384:
            return Response("request too large", status_code=413)
    except ValueError:
        return Response("invalid content-length", status_code=400)

    if request.method == "POST" and request.url.path == "/api/v1/reports":
        now = time.monotonic()
        key = request.client.host if request.client else "unknown"
        recent = _request_times[key]
        while recent and now - recent[0] >= _rate_limit_window_seconds:
            recent.popleft()
        if len(recent) >= _rate_limit_per_minute:
            return Response("rate limit exceeded", status_code=429, headers={"Retry-After": "60"})
        recent.append(now)
    if request.method == "POST" and request.url.path == "/api/ai/ask":
        now = time.monotonic()
        key = request.client.host if request.client else "unknown"
        recent = _ai_request_times[key]
        while recent and now - recent[0] >= _ai_rate_limit_window_seconds:
            recent.popleft()
        if len(recent) >= _ai_rate_limit_per_minute:
            return Response("rate limit exceeded", status_code=429, headers={"Retry-After": "60"})
        recent.append(now)
    return await call_next(request)


@app.get("/api/v1/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="baquiano-community-api", storage="sqlite")


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1)


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


@app.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, repository: Annotated[ReportRepository, Depends(get_repository)]) -> LoginResponse:
    if not is_auth_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="autenticación no habilitada en este despliegue",
        )
    from .auth import AuthNotConfigured, issue_token

    try:
        secret_checked = os.environ.get("BAQUIANO_AUTH_SECRET", "").strip()
        if not secret_checked:
            raise AuthNotConfigured("BAQUIANO_AUTH_SECRET no configurado")
    except AuthNotConfigured as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )

    client_host = "unknown"
    # rate limiting por host del cliente
    if _login_rate_limit(client_host):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="demasiados intentos de inicio de sesión; intente más tarde",
            headers={"Retry-After": "300"},
        )

    user = repository.verify_user_password(payload.email, payload.password)
    if user is None:
        record_login_attempt(client_host, success=False)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="credenciales inválidas",
        )

    token = issue_token(user.id)
    return LoginResponse(access_token=token, expires_in=_ttl_seconds())


def _ttl_seconds() -> int:
    try:
        return max(60, int(os.environ.get("BAQUIANO_AUTH_ACCESS_TTL_SECONDS", "900")))
    except ValueError:
        return 900


@app.post("/api/v1/reports", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    response: Response,
    current_user: Annotated[User | None, Depends(require_auth)],
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> ReportResponse:
    body = payload.model_dump(mode="json", exclude_none=True)
    owner_id = current_user.id if current_user is not None else None
    try:
        stored, created, compatible = repository.insert_idempotent(body, owner_id=owner_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    if not created and compatible:
        response.status_code = status.HTTP_200_OK
        return to_response(stored)
    if not created:
        raise HTTPException(status_code=409, detail="el UUID ya existe con contenido diferente")
    return to_response(stored)


@app.get("/api/v1/reports/{report_id}", response_model=ReportResponse)
def get_report(
    report_id: UUID,
    current_user: Annotated[User | None, Depends(get_current_user)],
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> ReportResponse:
    report = repository.get(str(report_id))
    if not report:
        raise HTTPException(status_code=404, detail="reporte no encontrado")
    if is_auth_enabled():
        if _has_global_report_permission(current_user):
            pass  # moderador/admin puede leer cualquier reporte
        elif current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="autenticación requerida",
            )
        elif report.owner_id is None:
            # Reportes históricos sin propietario: no atribuibles a ningún usuario.
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="reporte sin propietario asignado; no accesible para usuarios comunes",
            )
        elif report.owner_id != current_user.id:
            raise HTTPException(status_code=403, detail="no autorizado para leer este reporte")
    return to_response(report)


@app.delete("/api/v1/reports/{report_id}", status_code=status.HTTP_200_OK)
def delete_report(
    report_id: UUID,
    current_user: Annotated[User, Depends(require_auth)],
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> dict[str, str]:
    """Elimina lógicamente un reporte mediante tombstone.

    Requiere autenticación y autorización: solo el propietario o un rol con
    permiso global puede eliminar. El reporte no se borra físicamente; se
    escribe un tombstone para evitar su reintroducción al sincronizar.
    """
    report = repository.get(str(report_id))
    if not report:
        raise HTTPException(status_code=404, detail="reporte no encontrado")

    if _has_global_report_permission(current_user):
        pass  # moderador/admin puede eliminar cualquier reporte
    elif report.owner_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="reporte sin propietario asignado; no eliminable por usuarios comunes",
        )
    elif report.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="no autorizado para eliminar este reporte")

    tombstone = repository.get_tombstone(str(report_id))
    next_version = 1
    if tombstone is not None:
        next_version = int(tombstone.get("version", 1)) + 1

    repository.create_tombstone(
        report_id=str(report_id),
        deleted_by=current_user.id,
        version=next_version,
    )
    return {"status": "deleted", "report_id": str(report_id)}


class DeletedReportItem(BaseModel):
    report_id: str
    deleted_at: str
    deleted_by: str | None = None
    version: int


@app.get("/api/v1/reports/deleted", response_model=list[DeletedReportItem])
def list_deleted_reports(
    current_user: Annotated[User, Depends(require_auth)],
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> list[DeletedReportItem]:
    """Lista los tombstones de eliminación conocidos por el servidor.

    Cualquier usuario autenticado puede consultarlos para saber qué reportes
    fueron eliminados y no deben mostrarse ni reintroducirse localmente.
    """
    tombstones = repository.list_tombstones()
    return [
        DeletedReportItem(
            report_id=t["report_id"],
            deleted_at=t["deleted_at"],
            deleted_by=t.get("deleted_by"),
            version=int(t.get("version", 1)),
        )
        for t in tombstones
    ]


@app.get("/api/v1/reports", response_model=ReportPage)
def list_reports(
    current_user: Annotated[User | None, Depends(get_current_user)],
    repository: Annotated[ReportRepository, Depends(get_repository)],
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = None,
    bbox: str | None = None,
    verificationStatus: Literal["UNVERIFIED"] | None = None,
    receivedAfter: str | None = None,
) -> ReportPage:
    owner_id = current_user.id if (is_auth_enabled() and current_user is not None) else None
    rows = repository.list(
        limit=limit,
        verification_status=verificationStatus,
        received_after=receivedAfter,
        bbox=parse_bbox(bbox),
        cursor=decode_cursor(cursor),
        owner_id=owner_id,
    )
    has_more = len(rows) > limit
    visible = rows[:limit]
    return ReportPage(
        items=[to_response(report) for report in visible],
        nextCursor=encode_cursor(visible[-1]) if has_more and visible else None,
    )
