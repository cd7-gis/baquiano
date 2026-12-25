from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app
from app.repository import ReportRepository


def client(tmp_path: Path) -> TestClient:
    app.state.repository = ReportRepository(tmp_path / "test.db")
    return TestClient(app)


def payload(report_id: str | None = None) -> dict[str, object]:
    return {
        "id": report_id or str(uuid4()),
        "type": "BLOCKED_PATH",
        "description": "Árbol caído en el sendero",
        "latitude": 6.1842,
        "longitude": -75.6421,
        "createdAt": "2026-12-24T15:00:00Z",
        "source": "COMMUNITY_REPORT",
    }


def test_health_and_create_are_available(tmp_path: Path) -> None:
    api = client(tmp_path)
    assert api.get("/api/v1/health").json()["status"] == "ok"
    response = api.post("/api/v1/reports", json=payload())
    assert response.status_code == 201
    assert response.json()["syncStatus"] == "SYNCED"
    assert response.json()["verificationStatus"] == "UNVERIFIED"
    assert response.json()["serverReceivedAt"]


def test_animal_on_path_is_accepted_and_remains_unverified(tmp_path: Path) -> None:
    api = client(tmp_path)
    report = {
        **payload(),
        "type": "ANIMAL_ON_PATH",
        "animalContext": "LOOSE_ANIMAL",
        "animalKind": "  caballo  ",
    }
    response = api.post("/api/v1/reports", json=report)
    assert response.status_code == 201
    assert response.json()["type"] == "ANIMAL_ON_PATH"
    assert response.json()["verificationStatus"] == "UNVERIFIED"
    assert response.json()["animalContext"] == "LOOSE_ANIMAL"
    assert response.json()["animalKind"] == "caballo"


def test_animal_context_is_required_and_idempotency_includes_animal_fields(tmp_path: Path) -> None:
    api = client(tmp_path)
    report = {**payload(), "type": "ANIMAL_ON_PATH"}
    assert api.post("/api/v1/reports", json=report).status_code == 422
    report["animalContext"] = "TEMPORARY_CROSSING"
    first = api.post("/api/v1/reports", json=report)
    assert first.status_code == 201
    same = api.post("/api/v1/reports", json=report)
    assert same.status_code == 200
    report["animalContext"] = "RISK_BEHAVIOR"
    assert api.post("/api/v1/reports", json=report).status_code == 409


def test_same_uuid_and_same_payload_is_idempotent(tmp_path: Path) -> None:
    api = client(tmp_path)
    report = payload()
    first = api.post("/api/v1/reports", json=report)
    second = api.post("/api/v1/reports", json=report)
    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json()["id"] == report["id"]
    assert second.json()["serverReceivedAt"] == first.json()["serverReceivedAt"]


def test_same_uuid_with_different_payload_is_conflict(tmp_path: Path) -> None:
    api = client(tmp_path)
    report = payload()
    assert api.post("/api/v1/reports", json=report).status_code == 201
    report["description"] = "Contenido incompatible"
    assert api.post("/api/v1/reports", json=report).status_code == 409


def test_list_supports_limit_and_bbox_and_get_by_id(tmp_path: Path) -> None:
    api = client(tmp_path)
    report = payload()
    api.post("/api/v1/reports", json=report)
    api.post("/api/v1/reports", json={**payload(), "latitude": 7.0, "longitude": -74.0})

    page = api.get("/api/v1/reports?limit=1&bbox=6,-76,6.5,-75").json()
    assert len(page["items"]) == 1
    assert page["items"][0]["id"] == report["id"]
    fetched = api.get(f"/api/v1/reports/{report['id']}")
    assert fetched.status_code == 200


def test_validation_and_not_found(tmp_path: Path) -> None:
    api = client(tmp_path)
    invalid = {**payload(), "latitude": 91}
    assert api.post("/api/v1/reports", json=invalid).status_code == 422
    invalid_type = {**payload(), "type": "NOT_A_REPORT_TYPE"}
    assert api.post("/api/v1/reports", json=invalid_type).status_code == 422
    assert api.get(f"/api/v1/reports/{uuid4()}").status_code == 404


def test_frontend_preview_origin_is_allowed_for_sync(tmp_path: Path) -> None:
    api = client(tmp_path)
    for origin in ("http://localhost:4173", "http://127.0.0.1:4173", "http://localhost:5173"):
        response = api.options(
            "/api/v1/reports",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin
