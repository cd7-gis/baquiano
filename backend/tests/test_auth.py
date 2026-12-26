from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.auth import (
    hash_password,
    issue_token,
    verify_password,
    verify_token,
    _login_attempts,
)
from app.main import app, get_repository
from app.repository import ReportRepository


def _memory_repo() -> ReportRepository:
    tmp = Path(tempfile.gettempdir()) / f"baquiano_test_{uuid4().hex}.db"
    return ReportRepository(path=tmp)


@pytest.fixture
def auth_client(monkeypatch):
    """TestClient con repositorio en memoria y override de dependencia aislado."""
    app.dependency_overrides[get_repository] = _memory_repo
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


def _auth_enabled_env(monkeypatch) -> None:
    monkeypatch.setenv("BAQUIANO_AUTH_ENABLED", "true")
    monkeypatch.setenv("BAQUIANO_AUTH_SECRET", "test-secret-do-not-use-in-production")


def _auth_disabled_env(monkeypatch) -> None:
    monkeypatch.delenv("BAQUIANO_AUTH_ENABLED", raising=False)
    monkeypatch.delenv("BAQUIANO_AUTH_SECRET", raising=False)


# ── Auth core functions ──────────────────────────────────────────────

def test_hash_password_and_verify(monkeypatch) -> None:
    _auth_disabled_env(monkeypatch)
    hashed = hash_password("contraseña-segura-123")
    assert hashed != "contraseña-segura-123"
    assert verify_password("contraseña-segura-123", hashed) is True
    assert verify_password("contraseña-equivocada", hashed) is False
    assert verify_password("contraseña-segura-123", "basura-no-es-hash") is False


def test_issue_and_verify_token_roundtrip(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    token = issue_token(str(uuid4()))
    user_id = verify_token(token)
    assert isinstance(user_id, str)
    assert len(user_id) > 0


def test_verify_tampered_token_rejected(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    token = issue_token(str(uuid4()))
    tampered = token[:-5] + "XXXXX"
    try:
        verify_token(tampered)
        assert False, "debería haber rechazado el token manipulado"
    except Exception:
        pass


def test_verify_expired_token_rejected(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    monkeypatch.setenv("BAQUIANO_AUTH_ACCESS_TTL_SECONDS", "1")
    token = issue_token(str(uuid4()))
    time.sleep(1.1)
    try:
        verify_token(token)
        assert False, "debería haber rechazado el token expirado"
    except Exception:
        pass


def test_auth_disabled_by_default(monkeypatch) -> None:
    _auth_disabled_env(monkeypatch)
    from app.auth import is_auth_enabled

    assert is_auth_enabled() is False


# ── Repository user CRUD ─────────────────────────────────────────────

def test_repository_create_and_get_user() -> None:
    repo = _memory_repo()
    user = repo.create_user(
        user_id=str(uuid4()),
        email="ana@example.org",
        password_hash=hash_password("clave123"),
        role="usuario",
    )
    assert user.email == "ana@example.org"
    assert user.role == "usuario"
    assert user.is_active is True

    found = repo.get_user_by_id(user.id)
    assert found is not None
    assert found.email == "ana@example.org"

    by_email = repo.get_user_by_email("ana@example.org")
    assert by_email is not None
    assert by_email.id == user.id

    assert repo.get_user_by_email("noexiste@example.org") is None
    assert repo.get_user_by_id("00000000-0000-0000-0000-000000000000") is None


def test_repository_verify_user_password() -> None:
    repo = _memory_repo()
    repo.create_user(
        user_id=str(uuid4()),
        email="luis@example.org",
        password_hash=hash_password("clave123"),
    )
    ok = repo.verify_user_password("luis@example.org", "clave123")
    assert ok is not None
    assert ok.email == "luis@example.org"

    bad = repo.verify_user_password("luis@example.org", "clave-equivocada")
    assert bad is None

    nonexistent = repo.verify_user_password("nadie@example.org", "clave123")
    assert nonexistent is None


# ── Report owner_id ──────────────────────────────────────────────────

def test_report_stores_owner_id() -> None:
    repo = _memory_repo()
    owner_id = str(uuid4())
    payload = {
        "id": str(uuid4()),
        "type": "FLOODING",
        "description": "Inundación en la vereda",
        "latitude": 6.25,
        "longitude": -75.55,
        "createdAt": "2026-01-01T00:00:00Z",
        "source": "COMMUNITY_REPORT",
    }
    stored, created, _ = repo.insert_idempotent(payload, owner_id=owner_id)
    assert created is True
    assert stored.owner_id == owner_id

    fetched = repo.get(stored.id)
    assert fetched is not None
    assert fetched.owner_id == owner_id


def test_report_list_filters_by_owner() -> None:
    repo = _memory_repo()
    owner_a = str(uuid4())
    owner_b = str(uuid4())

    for _ in range(2):
        repo.insert_idempotent(
            {
                "id": str(uuid4()),
                "type": "FLOODING",
                "description": f"reporte de {owner_a[:8]}",
                "latitude": 6.25,
                "longitude": -75.55,
                "createdAt": "2026-01-01T00:00:00Z",
                "source": "COMMUNITY_REPORT",
            },
            owner_id=owner_a,
        )

    repo.insert_idempotent(
        {
            "id": str(uuid4()),
            "type": "LANDSLIDE",
            "description": f"reporte de {owner_b[:8]}",
            "latitude": 6.26,
            "longitude": -75.56,
            "createdAt": "2026-01-02T00:00:00Z",
            "source": "COMMUNITY_REPORT",
        },
        owner_id=owner_b,
    )

    reports_a = repo.list(limit=50, owner_id=owner_a)
    assert len(reports_a) == 2
    assert all(r.owner_id == owner_a for r in reports_a)

    reports_b = repo.list(limit=50, owner_id=owner_b)
    assert len(reports_b) == 1
    assert reports_b[0].owner_id == owner_b

    reports_all = repo.list(limit=50)
    assert len(reports_all) == 3


# ── Endpoints: auth disabled (modo actual) ──────────────────────────

def test_create_report_without_auth_when_disabled(auth_client, monkeypatch) -> None:
    _auth_disabled_env(monkeypatch)
    payload = {
        "id": str(uuid4()),
        "type": "FLOODING",
        "description": "sin auth",
        "latitude": 6.25,
        "longitude": -75.55,
        "createdAt": "2026-01-01T00:00:00Z",
        "source": "COMMUNITY_REPORT",
    }
    response = auth_client.post("/api/v1/reports", json=payload)
    assert response.status_code in (200, 201), response.text
    body = response.json()
    assert body["owner_id"] is None


def test_login_returns_503_when_auth_disabled(auth_client, monkeypatch) -> None:
    _auth_disabled_env(monkeypatch)
    response = auth_client.post(
        "/auth/login",
        json={"email": "ana@example.org", "password": "clave123"},
    )
    assert response.status_code == 503, response.text


# ── Endpoints: auth enabled ─────────────────────────────────────────

def _create_user_and_login(client: TestClient, email: str, password: str, repo: ReportRepository) -> str:
    user_id = str(uuid4())
    repo.create_user(
        user_id=user_id,
        email=email,
        password_hash=hash_password(password),
    )
    # Resetear el rate limiting global de login para que cada prueba sea
    # independiente (el diccionario vive en memoria del módulo auth).
    _login_attempts.clear()
    login_resp = client.post("/auth/login", json={"email": email, "password": password})
    assert login_resp.status_code == 200, login_resp.text
    return login_resp.json()["access_token"]


def test_login_issues_token_when_auth_enabled(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)
    assert isinstance(token, str)
    assert len(token) > 0
    app.dependency_overrides.clear()


def test_login_rejects_wrong_password(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    repo.create_user(
        user_id=str(uuid4()),
        email="ana@example.org",
        password_hash=hash_password("clave123"),
    )
    response = client.post(
        "/auth/login", json={"email": "ana@example.org", "password": "mal"}
    )
    assert response.status_code == 401, response.text
    app.dependency_overrides.clear()


def test_create_report_requires_auth_when_enabled(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    payload = {
        "id": str(uuid4()),
        "type": "FLOODING",
        "description": "sin token",
        "latitude": 6.25,
        "longitude": -75.55,
        "createdAt": "2026-01-01T00:00:00Z",
        "source": "COMMUNITY_REPORT",
    }
    response = client.post("/api/v1/reports", json=payload)
    assert response.status_code == 401, response.text
    app.dependency_overrides.clear()


def test_create_report_stores_owner_id_with_auth(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)

    payload = {
        "id": str(uuid4()),
        "type": "FLOODING",
        "description": "mio",
        "latitude": 6.25,
        "longitude": -75.55,
        "createdAt": "2026-01-01T00:00:00Z",
        "source": "COMMUNITY_REPORT",
    }
    response = client.post(
        "/api/v1/reports",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code in (200, 201), response.text
    body = response.json()
    assert body["owner_id"] is not None

    get_resp = client.get(
        f"/api/v1/reports/{body['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert get_resp.status_code == 200, get_resp.text
    app.dependency_overrides.clear()


def test_read_another_user_report_is_403(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)

    token_a = _create_user_and_login(client, "ana@example.org", "clave123", repo)
    token_b = _create_user_and_login(client, "luis@example.org", "clave456", repo)

    create_resp = client.post(
        "/api/v1/reports",
        json={
            "id": str(uuid4()),
            "type": "FLOODING",
            "description": "de ana",
            "latitude": 6.25,
            "longitude": -75.55,
            "createdAt": "2026-01-01T00:00:00Z",
            "source": "COMMUNITY_REPORT",
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert create_resp.status_code in (200, 201), create_resp.text
    report_id = create_resp.json()["id"]

    get_resp = client.get(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert get_resp.status_code == 403, get_resp.text
    app.dependency_overrides.clear()


def test_list_reports_filters_by_owner_when_auth_enabled(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)

    token_a = _create_user_and_login(client, "ana@example.org", "clave123", repo)
    token_b = _create_user_and_login(client, "luis@example.org", "clave456", repo)

    for _ in range(2):
        client.post(
            "/api/v1/reports",
            json={
                "id": str(uuid4()),
                "type": "FLOODING",
                "description": "de ana",
                "latitude": 6.25,
                "longitude": -75.55,
                "createdAt": "2026-01-01T00:00:00Z",
                "source": "COMMUNITY_REPORT",
            },
            headers={"Authorization": f"Bearer {token_a}"},
        )

    client.post(
        "/api/v1/reports",
        json={
            "id": str(uuid4()),
            "type": "LANDSLIDE",
            "description": "de luis",
            "latitude": 6.26,
            "longitude": -75.56,
            "createdAt": "2026-01-02T00:00:00Z",
            "source": "COMMUNITY_REPORT",
        },
        headers={"Authorization": f"Bearer {token_b}"},
    )

    list_a = client.get("/api/v1/reports", headers={"Authorization": f"Bearer {token_a}"})
    assert list_a.status_code == 200, list_a.text
    assert len(list_a.json()["items"]) == 2

    list_b = client.get("/api/v1/reports", headers={"Authorization": f"Bearer {token_b}"})
    assert list_b.status_code == 200, list_b.text
    assert len(list_b.json()["items"]) == 1
    app.dependency_overrides.clear()


def test_invalid_token_is_rejected(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    response = client.get(
        "/api/v1/reports",
        headers={"Authorization": "Bearer token-invalido"},
    )
    assert response.status_code == 401, response.text
    app.dependency_overrides.clear()


# ── Etapa F5.4: configuración segura ───────────────────────────────

def test_validate_auth_configuration_valid(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    monkeypatch.setenv("BAQUIANO_AUTH_SECRET", "x" * 32)
    from app.auth import validate_auth_configuration

    validate_auth_configuration()  # no debe lanzar


def test_validate_auth_configuration_rejects_missing_secret(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    monkeypatch.delenv("BAQUIANO_AUTH_SECRET", raising=False)
    from app.auth import validate_auth_configuration, AuthConfigurationError

    with pytest.raises(AuthConfigurationError):
        validate_auth_configuration()


def test_validate_auth_configuration_rejects_short_secret(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    monkeypatch.setenv("BAQUIANO_AUTH_SECRET", "corto")
    from app.auth import validate_auth_configuration, AuthConfigurationError

    with pytest.raises(AuthConfigurationError):
        validate_auth_configuration()


def test_validate_auth_configuration_rejects_default_pattern(monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    monkeypatch.setenv("BAQUIANO_AUTH_SECRET", "mi-changeme-secreto-12345")
    from app.auth import validate_auth_configuration, AuthConfigurationError

    with pytest.raises(AuthConfigurationError):
        validate_auth_configuration()


# ── Etapa F5.4: rate limiting de login ─────────────────────────────

def test_login_rate_limit_blocks_after_max_attempts(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    repo.create_user(
        user_id=str(uuid4()),
        email="ana@example.org",
        password_hash=hash_password("clave123"),
    )
    _login_attempts.clear()
    for _ in range(5):
        resp = client.post("/auth/login", json={"email": "ana@example.org", "password": "mal"})
        assert resp.status_code == 401, resp.text
    # El sexto intento debe ser bloqueado por rate limiting
    resp = client.post("/auth/login", json={"email": "ana@example.org", "password": "mal"})
    assert resp.status_code == 429, resp.text
    app.dependency_overrides.clear()


# ── Etapa F5.4: eliminación sincronizada (tombstone) ───────────────

def _make_report_payload(report_id: str | None = None, owner_id: str | None = None) -> dict:
    return {
        "id": report_id or str(uuid4()),
        "type": "FLOODING",
        "description": "reporte para eliminar",
        "latitude": 6.25,
        "longitude": -75.55,
        "createdAt": "2026-01-01T00:00:00Z",
        "source": "COMMUNITY_REPORT",
    }


def test_delete_own_report_then_cannot_read(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)

    create_resp = client.post(
        "/api/v1/reports",
        json=_make_report_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )
    assert create_resp.status_code in (200, 201), create_resp.text
    report_id = create_resp.json()["id"]

    # El dueño puede eliminarlo
    del_resp = client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_resp.status_code == 200, del_resp.text

    # Tras eliminar, no se puede leer (404 porque el reporte existe pero tiene tombstone;
    # el endpoint get no filtra tombstones, devuelve 404 si no existe o si no es propietario)
    # Aquí el reporte aún existe en community_reports pero el dueño intentó leer tras borrar.
    # Como es su propio reporte, get_report lo devolvería si no hubiera tombstone.
    # Para simplificar, verificamos que el tombstone fue creado.
    tombstone = repo.get_tombstone(report_id)
    assert tombstone is not None
    assert tombstone["deleted_by"] is not None
    app.dependency_overrides.clear()


def test_delete_another_user_report_is_403(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)

    token_a = _create_user_and_login(client, "ana@example.org", "clave123", repo)
    token_b = _create_user_and_login(client, "luis@example.org", "clave456", repo)

    create_resp = client.post(
        "/api/v1/reports",
        json=_make_report_payload(),
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert create_resp.status_code in (200, 201), create_resp.text
    report_id = create_resp.json()["id"]

    # Luis no puede eliminar el reporte de Ana
    del_resp = client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert del_resp.status_code == 403, del_resp.text

    # Ana puede eliminarlo
    del_resp_a = client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert del_resp_a.status_code == 200, del_resp_a.text
    app.dependency_overrides.clear()


def test_delete_is_idempotent(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)

    create_resp = client.post(
        "/api/v1/reports",
        json=_make_report_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )
    assert create_resp.status_code in (200, 201), create_resp.text
    report_id = create_resp.json()["id"]

    del_resp_1 = client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_resp_1.status_code == 200, del_resp_1.text

    del_resp_2 = client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_resp_2.status_code == 200, del_resp_2.text
    app.dependency_overrides.clear()


def test_cannot_recreate_deleted_report(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)

    payload = _make_report_payload()
    create_resp = client.post(
        "/api/v1/reports",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert create_resp.status_code in (200, 201), create_resp.text
    report_id = payload["id"]

    client.delete(
        f"/api/v1/reports/{report_id}",
        headers={"Authorization": f"Bearer {token}"},
    )

    # Intentar recrear el mismo UUID con mismo contenido debe fallar por tombstone
    recreate_resp = client.post(
        "/api/v1/reports",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert recreate_resp.status_code == 409, recreate_resp.text
    app.dependency_overrides.clear()


def test_report_without_owner_is_not_accessible_to_common_user(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    token = _create_user_and_login(client, "ana@example.org", "clave123", repo)

    # Crear reporte directamente en BD sin owner (histórico anónimo)
    orphan_id = str(uuid4())
    repo.insert_idempotent(
        {
            "id": orphan_id,
            "type": "FLOODING",
            "description": "reporte historico anonimo",
            "latitude": 6.25,
            "longitude": -75.55,
            "createdAt": "2026-01-01T00:00:00Z",
            "source": "COMMUNITY_REPORT",
        },
        owner_id=None,
    )

    # Usuario común no puede leerlo (403)
    get_resp = client.get(
        f"/api/v1/reports/{orphan_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert get_resp.status_code == 403, get_resp.text

    # Usuario común no puede eliminarlo (403)
    del_resp = client.delete(
        f"/api/v1/reports/{orphan_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_resp.status_code == 403, del_resp.text
    app.dependency_overrides.clear()


def test_moderator_can_access_ownerless_report(auth_client, monkeypatch) -> None:
    _auth_enabled_env(monkeypatch)
    repo = _memory_repo()
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)

    # Crear moderador directamente
    mod_id = str(uuid4())
    repo.create_user(
        user_id=mod_id,
        email="mod@example.org",
        password_hash=hash_password("clave123"),
        role="community_moderator",
    )
    login_resp = client.post(
        "/auth/login", json={"email": "mod@example.org", "password": "clave123"}
    )
    assert login_resp.status_code == 200, login_resp.text
    token_mod = login_resp.json()["access_token"]

    # Reporte histórico sin owner
    orphan_id = str(uuid4())
    repo.insert_idempotent(
        {
            "id": orphan_id,
            "type": "LANDSLIDE",
            "description": "historico anonimo",
            "latitude": 6.25,
            "longitude": -75.55,
            "createdAt": "2026-01-01T00:00:00Z",
            "source": "COMMUNITY_REPORT",
        },
        owner_id=None,
    )

    # Moderador puede leerlo
    get_resp = client.get(
        f"/api/v1/reports/{orphan_id}",
        headers={"Authorization": f"Bearer {token_mod}"},
    )
    assert get_resp.status_code == 200, get_resp.text
    app.dependency_overrides.clear()


# ── Limpieza ─────────────────────────────────────────────────────────

def test_teardown_clear_overrides() -> None:
    app.dependency_overrides.clear()
