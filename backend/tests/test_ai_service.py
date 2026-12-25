from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from http.client import HTTPResponse
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app import ai_routes
from app.ai_service import (
    AiNotConfigured,
    AiProviderFailure,
    ALLOWED_AI_INDICATOR_IDS,
    generate_ai_content,
    get_provider_config,
)
from app import main as main_module
from app.main import app


EXPECTED_ALLOWED_IDS = {
    "osm_roads_count",
    "osm_roads_length_km",
    "osm_roads_with_name_pct",
    "osm_education_rural_count",
    "osm_education_urban_count",
    "osm_education_unclassified_count",
    "osm_health_count",
    "osm_bridges_count",
    "osm_fords_count",
    "local_barrios_official_count",
    "local_veredas_official_count",
}


def client() -> TestClient:
    return TestClient(app)


def base_indicator(indicator_id: str = "osm_roads_count") -> dict[str, object]:
    return {
        "indicatorId": indicator_id,
        "label": "Vías OSM registradas",
        "value": 123,
        "unit": "vías",
        "geographicScope": "AOI exploratorio",
        "source": "OpenStreetMap (Overpass API, ODbL 1.0)",
        "sourceDate": "2026-12-24T00:57:36Z",
        "calculationMethod": "Conteo directo de ways",
        "limitations": "Consulta exploratoria; no certifica transitabilidad.",
        "classificationStatus": "OSM_UNVERIFIED",
        "dataCoverage": "EXPLORATORY_AOI",
    }


def request_payload(indicator_id: str = "osm_roads_count") -> dict[str, object]:
    return {
        "question": "¿Qué representa el conteo de vías?",
        "context": {
            "schemaVersion": 1,
            "generatedAtUtc": "2026-12-25T10:00:00Z",
            "locale": "es",
            "guardrails": ["Responder con evidencia."],
            "indicators": [base_indicator(indicator_id)],
        },
    }


@pytest.fixture(autouse=True)
def reset_ai_rate_limit() -> None:
    """Reset AI rate-limiter state before each test to avoid 429 from prior requests."""
    main_module._ai_request_times.clear()


@pytest.fixture
def provider_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Enable the AI provider with fake env vars so service-layer tests can mock urlopen."""
    monkeypatch.setenv("BAQUIANO_AI_ENABLED", "true")
    monkeypatch.setenv("BAQUIANO_AI_PROVIDER", "openai_compatible")
    monkeypatch.setenv("BAQUIANO_AI_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("BAQUIANO_AI_API_KEY", "sk-test-fake")
    monkeypatch.setenv("BAQUIANO_AI_MODEL", "test-model")


# ---------------------------------------------------------------------------
# Allowlist constants
# ---------------------------------------------------------------------------

def test_allowed_indicator_ids_match_expected_set() -> None:
    assert ALLOWED_AI_INDICATOR_IDS == EXPECTED_ALLOWED_IDS
    assert "community_reports_local_count" not in ALLOWED_AI_INDICATOR_IDS


# ---------------------------------------------------------------------------
# Contract and validation
# ---------------------------------------------------------------------------

def test_all_11_allowed_indicators_accepted(monkeypatch) -> None:
    async def not_configured(*args, **kwargs):
        raise ai_routes.AiNotConfigured("not configured")

    monkeypatch.setattr(ai_routes, "generate_ai_content", not_configured)
    # Raise the per-minute cap so 11 sequential requests don't trip the limiter.
    monkeypatch.setattr(main_module, "_ai_rate_limit_per_minute", 1000)
    main_module._ai_request_times.clear()
    for indicator_id in EXPECTED_ALLOWED_IDS:
        response = client().post("/api/ai/ask", json=request_payload(indicator_id))
        assert response.status_code == 503, f"{indicator_id} was rejected: {response.text}"


def test_community_reports_local_count_rejected() -> None:
    payload = request_payload("community_reports_local_count")
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 422


def test_unknown_indicator_id_rejected() -> None:
    payload = request_payload("indicador_inexistente")
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 422


def test_extra_fields_not_authorized() -> None:
    payload = request_payload()
    payload["unexpected"] = "not allowed"
    assert client().post("/api/ai/ask", json=payload).status_code == 422


def test_classification_status_and_data_coverage_validated() -> None:
    payload = request_payload()
    context = payload["context"]
    assert isinstance(context, dict)
    context["indicators"][0]["classificationStatus"] = "INVALID_STATUS"  # type: ignore[index]
    assert client().post("/api/ai/ask", json=payload).status_code == 422

    payload = request_payload()
    context = payload["context"]
    assert isinstance(context, dict)
    context["indicators"][0]["dataCoverage"] = "INVALID_COVERAGE"  # type: ignore[index]
    assert client().post("/api/ai/ask", json=payload).status_code == 422


def test_question_out_of_limits_rejected() -> None:
    payload = request_payload()
    payload["question"] = "x" * 1001
    assert client().post("/api/ai/ask", json=payload).status_code == 422


def test_blank_question_rejected() -> None:
    payload = request_payload()
    payload["question"] = "   "
    assert client().post("/api/ai/ask", json=payload).status_code == 422


# ---------------------------------------------------------------------------
# Sources from server-side catalog
# ---------------------------------------------------------------------------

def test_sources_built_from_server_catalog_not_client_source(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "Respuesta basada en indicadores.",
            "used_indicator_ids": ["osm_roads_count"],
            "insufficient_evidence": False,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    payload = request_payload()
    context = payload["context"]
    assert isinstance(context, dict)
    context["indicators"][0]["source"] = "Fuente inventada por el cliente"

    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["sources"][0]["source_name"] == "OpenStreetMap"
    assert body["sources"][0]["reference_id"] == "osm_roads_count:osm"
    assert "Fuente inventada" not in str(body["sources"])


def test_education_indicator_gets_both_osm_and_geomedellin(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "Educación en territorio.",
            "used_indicator_ids": ["osm_education_rural_count"],
            "insufficient_evidence": False,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    payload = request_payload("osm_education_rural_count")
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 200
    body = response.json()
    source_names = {s["source_name"] for s in body["sources"]}
    assert source_names == {"OpenStreetMap", "GeoMedellín"}


def test_barrios_indicator_gets_only_geomedellin(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "Barrios oficiales.",
            "used_indicator_ids": ["local_barrios_official_count"],
            "insufficient_evidence": False,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    payload = request_payload("local_barrios_official_count")
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 200
    body = response.json()
    source_names = {s["source_name"] for s in body["sources"]}
    assert source_names == {"GeoMedellín"}
    assert all(s["reference_id"].endswith("OD234_42850") for s in body["sources"])


def test_unknown_identifier_produces_no_bibliographic_reference(monkeypatch) -> None:
    async def generated(*args, **kwargs):
        return {
            "answer": "Respuesta.",
            "used_indicator_ids": ["indicador_no_existe"],
            "insufficient_evidence": True,
        }

    monkeypatch.setattr(ai_routes, "generate_ai_content", generated)
    payload = request_payload()
    response = client().post("/api/ai/ask", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["sources"] == []
    assert body["insufficient_evidence"] is True


# ---------------------------------------------------------------------------
# Service layer
# ---------------------------------------------------------------------------

def _fake_urlopen(json_payload: bytes, status: int = 200) -> MagicMock:
    mock_resp = MagicMock(spec=HTTPResponse)
    mock_resp.status = status
    mock_resp.read.return_value = json_payload
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False
    return mock_resp


def _run(coro):
    return asyncio.run(coro)


def test_service_parses_valid_json_response(provider_env) -> None:
    inner = json.dumps({"answer": "Hola mundo", "used_indicator_ids": ["osm_roads_count"], "insufficient_evidence": False})
    payload = json.dumps({"choices": [{"message": {"content": inner}}]}).encode("utf-8")
    with patch("app.ai_service.urlopen", return_value=_fake_urlopen(payload)):
        result = _run(generate_ai_content(
            "¿Qué hay?",
            {"schemaVersion": 1, "generatedAtUtc": "2026-12-25T10:00:00Z", "indicators": [base_indicator()]},
            "es",
        ))
    assert result["answer"] == "Hola mundo"
    assert result["used_indicator_ids"] == ["osm_roads_count"]
    assert result["insufficient_evidence"] is False


def test_service_rejects_malformed_json(provider_env) -> None:
    with patch("app.ai_service.urlopen", return_value=_fake_urlopen(b"{not valid json")):
        with pytest.raises(AiProviderFailure):
            _run(generate_ai_content(
                "¿Qué hay?",
                {"schemaVersion": 1, "generatedAtUtc": "2026-12-25T10:00:00Z", "indicators": [base_indicator()]},
                "es",
            ))


def test_service_rejects_empty_content(provider_env) -> None:
    with patch("app.ai_service.urlopen", return_value=_fake_urlopen(b"")):
        with pytest.raises(AiProviderFailure):
            _run(generate_ai_content(
                "¿Qué hay?",
                {"schemaVersion": 1, "generatedAtUtc": "2026-12-25T10:00:00Z", "indicators": [base_indicator()]},
                "es",
            ))


def test_service_handles_http_error(provider_env) -> None:
    from urllib.error import HTTPError

    mock_resp = MagicMock(spec=HTTPResponse)
    mock_resp.code = 502
    mock_resp.read.return_value = b"internal error"
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False

    http_error = HTTPError("http://localhost:11434/v1/chat/completions", 502, "Bad Gateway", {}, mock_resp)

    def raise_http_error(*args, **kwargs):
        raise http_error

    with patch("app.ai_service.urlopen", side_effect=raise_http_error):
        with pytest.raises(AiProviderFailure):
            _run(generate_ai_content(
                "¿Qué hay?",
                {"schemaVersion": 1, "generatedAtUtc": "2026-12-25T10:00:00Z", "indicators": [base_indicator()]},
                "es",
            ))


def test_service_handles_timeout(provider_env) -> None:
    with patch("app.ai_service.urlopen", side_effect=TimeoutError("timed out")):
        with pytest.raises(AiProviderFailure):
            _run(generate_ai_content(
                "¿Qué hay?",
                {"schemaVersion": 1, "generatedAtUtc": "2026-12-25T10:00:00Z", "indicators": [base_indicator()]},
                "es",
            ))


def test_service_filters_indicators_against_allowlist(provider_env) -> None:
    captured_body = None

    def fake_urlopen(req: MagicMock, **kwargs) -> MagicMock:
        nonlocal captured_body
        captured_body = req
        content = json.dumps({"answer": "ok", "used_indicator_ids": [], "insufficient_evidence": True})
        return _fake_urlopen(
            json.dumps({"choices": [{"message": {"content": content}}]}).encode("utf-8")
        )

    full_context = {
        "schemaVersion": 1,
        "generatedAtUtc": "2026-12-25T10:00:00Z",
        "indicators": [
            base_indicator("osm_roads_count"),
            {
                **base_indicator("community_reports_local_count"),
                "indicatorId": "community_reports_local_count",
            },
            {"indicatorId": "indicador_falso"},
        ],
    }

    with patch("app.ai_service.urlopen", side_effect=fake_urlopen):
        _run(generate_ai_content("¿Qué hay?", full_context, "es"))

    raw_body = captured_body.read() if hasattr(captured_body, "read") else str(captured_body)
    if isinstance(raw_body, bytes):
        raw_body = raw_body.decode("utf-8")

    assert "community_reports_local_count" not in raw_body
    assert "indicador_falso" not in raw_body


def test_service_no_real_http_request_made() -> None:
    with patch("app.ai_service.urlopen") as mock_urlopen:
        mock_urlopen.side_effect = AssertionError("no real HTTP request should be made")
        with pytest.raises(AiNotConfigured):
            _run(generate_ai_content("¿Qué hay?", {"indicators": [base_indicator()]}, "es"))


# ---------------------------------------------------------------------------
# Error answers
# ---------------------------------------------------------------------------

def test_error_answer_unavailable_spanish() -> None:
    result = ai_routes._error_answer("unavailable", "es")
    assert result.status == "unavailable"
    assert result.answer == "No se pudo obtener una respuesta del proveedor de IA."
    assert result.sources == []
    assert result.insufficient_evidence is True


def test_error_answer_error_english() -> None:
    result = ai_routes._error_answer("error", "en")
    assert result.status == "error"
    assert result.answer == "A response could not be obtained from the AI provider."


def test_unavailable_without_configuration(monkeypatch) -> None:
    async def not_configured(*args, **kwargs):
        raise ai_routes.AiNotConfigured("not configured")

    monkeypatch.setattr(ai_routes, "generate_ai_content", not_configured)
    response = client().post("/api/ai/ask", json=request_payload())
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "unavailable"
    assert body["answer"] == "No se pudo obtener una respuesta del proveedor de IA."
    assert body["sources"] == []
    assert body["data_timestamp"] is None
    assert body["insufficient_evidence"] is True
    assert body["generated_at"].endswith("Z")


# ---------------------------------------------------------------------------
# Provider config (no real connection)
# ---------------------------------------------------------------------------

def test_provider_config_not_configured_by_default(monkeypatch) -> None:
    monkeypatch.delenv("BAQUIANO_AI_ENABLED", raising=False)
    with pytest.raises(AiNotConfigured):
        get_provider_config()


def test_provider_config_requires_https_except_localhost(monkeypatch) -> None:
    monkeypatch.setenv("BAQUIANO_AI_ENABLED", "true")
    monkeypatch.setenv("BAQUIANO_AI_PROVIDER", "openai_compatible")
    monkeypatch.setenv("BAQUIANO_AI_BASE_URL", "http://evil.example.com/v1")
    monkeypatch.setenv("BAQUIANO_AI_API_KEY", "sk-test")
    monkeypatch.setenv("BAQUIANO_AI_MODEL", "test-model")
    with pytest.raises(AiNotConfigured):
        get_provider_config()


def test_provider_config_allows_localhost_http(monkeypatch) -> None:
    monkeypatch.setenv("BAQUIANO_AI_ENABLED", "true")
    monkeypatch.setenv("BAQUIANO_AI_PROVIDER", "openai_compatible")
    monkeypatch.setenv("BAQUIANO_AI_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("BAQUIANO_AI_API_KEY", "sk-test")
    monkeypatch.setenv("BAQUIANO_AI_MODEL", "test-model")
    cfg = get_provider_config()
    assert cfg.base_url == "http://localhost:11434/v1"
