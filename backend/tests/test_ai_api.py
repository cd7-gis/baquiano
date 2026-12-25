from __future__ import annotations

from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app import ai_routes
from app.main import app


def client() -> TestClient:
    return TestClient(app)


def indicator(
    indicator_id: str = "osm_roads_count",
    *,
    source: str = "OpenStreetMap (Overpass API, ODbL 1.0)",
    status: str = "OSM_UNVERIFIED",
    coverage: str = "EXPLORATORY_AOI",
) -> dict[str, object]:
    return {
        "indicatorId": indicator_id,
        "label": "Vías OSM registradas",
        "value": 123,
        "unit": "vías",
        "geographicScope": "AOI exploratorio",
        "source": source,
        "sourceDate": "2026-12-24T00:57:36Z",
        "calculationMethod": "Conteo directo de ways",
        "limitations": "Consulta exploratoria; no certifica transitabilidad.",
        "classificationStatus": status,
        "dataCoverage": coverage,
    }


def request_payload() -> dict[str, object]:
    return {
        "question": "¿Qué representa el conteo de vías?",
        "context": {
            "schemaVersion": 1,
            "generatedAtUtc": "2026-12-25T10:00:00Z",
            "locale": "es",
            "guardrails": ["Responder con evidencia."],
            "indicators": [indicator()],
        },
    }


def test_ai_endpoint_returns_structured_unavailable_response(monkeypatch) -> None:
    async def not_configured(*args, **kwargs):
        raise ai_routes.AiNotConfigured("not configured")

    monkeypatch.setattr(ai_routes, "generate_ai_content", not_configured)
    response = client().post("/api/ai/ask", json=request_payload())

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "unavailable"
    assert body["answer"]
    assert body["sources"] == []
    assert body["data_timestamp"] is None
    assert body["limitations"]
    assert body["insufficient_evidence"] is True
    assert body["generated_at"].endswith("Z")


def test_ai_endpoint_builds_sources_from_context_not_model_text(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "El contexto contiene 123 vías registradas en OSM.",
            "used_indicator_ids": ["osm_roads_count", "untrusted-invented-id"],
            "insufficient_evidence": False,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    response = client().post("/api/ai/ask", json=request_payload())

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["sources"][0]["source_name"] == "OpenStreetMap"
    assert body["sources"][0]["information_type"] == "Datos cartográficos colaborativos"
    assert body["sources"][0]["reference_id"] == "osm_roads_count:osm"
    assert all("untrusted-invented-id" not in source["reference_id"] for source in body["sources"])
    assert body["data_timestamp"] == "2026-12-25T10:00:00Z"
    assert body["generated_at"].endswith("Z")
    assert len(body["limitations"]) >= 3


def test_ai_endpoint_rejects_local_community_report_indicators() -> None:
    payload = request_payload()
    context = payload["context"]
    assert isinstance(context, dict)
    context["indicators"] = [
        indicator(
            "community_reports_local_count",
            source="IndexedDB local (COMMUNITY_REPORT)",
            status="COMMUNITY_UNVERIFIED_LOCAL",
            coverage="DEVICE_LOCAL_ONLY",
        )
    ]
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 422


def test_ai_endpoint_rejects_extra_fields_and_oversized_questions() -> None:
    payload = request_payload()
    payload["unexpected"] = "not allowed"
    assert client().post("/api/ai/ask", json=payload).status_code == 422

    payload = request_payload()
    payload["question"] = "x" * 1001
    assert client().post("/api/ai/ask", json=payload).status_code == 422


def test_ai_endpoint_requires_timezone_in_context_timestamp() -> None:
    payload = request_payload()
    context = payload["context"]
    assert isinstance(context, dict)
    context["generatedAtUtc"] = "2026-12-25T10:00:00"
    assert client().post("/api/ai/ask", json=payload).status_code == 422


def test_ai_endpoint_does_not_return_model_claim_without_valid_evidence_ids(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "Afirmación no respaldada.",
            "used_indicator_ids": ["not-in-context"],
            "insufficient_evidence": False,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    response = client().post("/api/ai/ask", json=request_payload())

    assert response.status_code == 200
    body = response.json()
    assert body["insufficient_evidence"] is True
    assert body["sources"] == []
    assert "No hay indicadores" in body["answer"]
