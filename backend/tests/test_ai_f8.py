from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import ai_routes
from app import main as main_module
from app.main import app


def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def reset_ai_rate_limit() -> None:
    main_module._ai_request_times.clear()


def base_payload() -> dict[str, object]:
    return {
        "question": "Que indica este indicador?",
        "context": {
            "schemaVersion": 1,
            "generatedAtUtc": "2026-12-25T10:00:00Z",
            "locale": "es",
            "guardrails": [],
            "indicators": [
                {
                    "indicatorId": "osm_roads_count",
                    "label": "Vias OSM registradas",
                    "value": 10,
                    "unit": "vias",
                    "geographicScope": "AOI",
                    "source": "OpenStreetMap",
                    "sourceDate": "2026-12-24T00:57:36Z",
                    "calculationMethod": "conteo",
                    "limitations": "limitacion",
                    "classificationStatus": "OSM_UNVERIFIED",
                    "dataCoverage": "EXPLORATORY_AOI",
                }
            ],
        },
    }


def test_ai_status_unavailable_without_config(monkeypatch) -> None:
    monkeypatch.delenv("BAQUIANO_AI_ENABLED", raising=False)
    r = client().get("/api/ai/status")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "unavailable"
    assert body["provider_configured"] is False


def test_ai_rejects_community_context_without_authorization() -> None:
    payload = base_payload()
    payload["communityContext"] = {"authorized": False, "items": [{"reportType": "FLOODING", "createdDate": "2026-12-25"}]}
    r = client().post("/api/ai/ask", json=payload)
    assert r.status_code == 422


def test_ai_rejects_community_context_with_forbidden_fields() -> None:
    payload = base_payload()
    payload["communityContext"] = {
        "authorized": True,
        "items": [{"reportType": "FLOODING", "createdDate": "2026-12-25", "latitude": 6.1}],
    }
    r = client().post("/api/ai/ask", json=payload)
    assert r.status_code == 422


def test_ai_accepts_minimal_community_context_and_forwards_only_minimized(monkeypatch) -> None:
    captured = {}

    async def fake_generate(question, context, locale, community_context=None):
        captured["community_context"] = community_context
        return {"answer": "ok", "used_indicator_ids": ["osm_roads_count"], "insufficient_evidence": False}

    monkeypatch.setattr(ai_routes, "generate_ai_content", fake_generate)
    payload = base_payload()
    payload["communityContext"] = {
        "authorized": True,
        "items": [{"reportType": "FLOODING", "createdDate": "2026-12-25"}],
    }
    r = client().post("/api/ai/ask", json=payload)
    assert r.status_code == 200
    cc = captured["community_context"]
    assert cc["authorizedForThisQueryOnly"] is True
    assert cc["items"] == [{"reportType": "FLOODING", "createdDate": "2026-12-25", "animalContext": None}]
    # no forbidden keys
    assert set(cc.keys()) == {"authorizedForThisQueryOnly", "notice", "items"}
    assert set(cc["items"][0].keys()) == {"reportType", "createdDate", "animalContext"}
