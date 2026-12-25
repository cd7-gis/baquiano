from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .ai_service import AiNotConfigured, AiProviderFailure, generate_ai_content, is_ai_configured

router = APIRouter(tags=["AI"])

ALLOWED_AI_INDICATOR_IDS = {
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

# Server-side source catalog keyed by indicatorId. Source attribution is
# determined exclusively by the server, never by the client-supplied `source`
# field. Each entry lists the source keys that apply to the indicator.
SOURCE_CATALOG: dict[str, list[str]] = {
    "osm_roads_count": ["openstreetmap"],
    "osm_roads_length_km": ["openstreetmap"],
    "osm_roads_with_name_pct": ["openstreetmap"],
    "osm_education_rural_count": ["openstreetmap", "geomedellin"],
    "osm_education_urban_count": ["openstreetmap", "geomedellin"],
    "osm_education_unclassified_count": ["openstreetmap", "geomedellin"],
    "osm_health_count": ["openstreetmap"],
    "osm_bridges_count": ["openstreetmap"],
    "osm_fords_count": ["openstreetmap"],
    "local_barrios_official_count": ["geomedellin"],
    "local_veredas_official_count": ["geomedellin"],
}

_SOURCE_META = {
    "openstreetmap": {
        "source_name": "OpenStreetMap",
        "entity": "OpenStreetMap contributors",
        "information_type_es": "Datos cartográficos colaborativos",
        "information_type_en": "Collaborative cartographic data",
        "reference_id_suffix": "osm",
        "url": "https://www.openstreetmap.org/copyright",
    },
    "geomedellin": {
        "source_name": "GeoMedellín",
        "entity": "Alcaldía de Medellín — Departamento Administrativo de Planeación",
        "information_type_es": "Cartografía territorial institucional de referencia",
        "information_type_en": "Institutional territorial reference cartography",
        "reference_id_suffix": "geomedellin:OD234_42850",
        "url": "https://www.medellin.gov.co/geomedellin/datosAbiertos",
        "source_date": "2014-12-17",
    },
}


class AiIndicatorInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)

    indicatorId: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=160)
    value: float | None
    unit: str = Field(max_length=40)
    geographicScope: str = Field(min_length=1, max_length=200)
    source: str = Field(min_length=1, max_length=240)
    sourceDate: str | None = Field(default=None, max_length=60)
    calculationMethod: str = Field(min_length=1, max_length=300)
    limitations: str = Field(min_length=1, max_length=500)
    classificationStatus: Literal[
        "OSM_UNVERIFIED",
        "SPATIAL_MATCH_REFERENCE_ONLY",
        "OFFICIAL_REFERENCE_LOCAL",
        "COMMUNITY_UNVERIFIED_LOCAL",
        "UNAVAILABLE",
    ]
    dataCoverage: Literal[
        "EXPLORATORY_AOI",
        "TECHNICAL_BBOX_F3B",
        "SAN_ANTONIO_DE_PRADO",
        "MEDELLIN_MUNICIPAL",
        "ANTIOQUIA_DEPARTMENT",
        "DEVICE_LOCAL_ONLY",
        "UNAVAILABLE",
    ]

    @model_validator(mode="after")
    def exclude_community_reports(self) -> "AiIndicatorInput":
        if (
            self.indicatorId == "community_reports_local_count"
            or self.classificationStatus == "COMMUNITY_UNVERIFIED_LOCAL"
            or self.dataCoverage == "DEVICE_LOCAL_ONLY"
        ):
            raise ValueError("community report data must not be sent to the AI provider")
        return self

    @field_validator("indicatorId")
    @classmethod
    def validate_allowed_indicator(cls, value: str) -> str:
        if value not in ALLOWED_AI_INDICATOR_IDS:
            raise ValueError(f"indicatorId no permitido: {value}")
        return value


class AiContextInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    schemaVersion: Literal[1]
    generatedAtUtc: datetime
    locale: Literal["es", "en"]
    guardrails: list[str] = Field(default_factory=list, max_length=20)
    indicators: list[AiIndicatorInput] = Field(min_length=1, max_length=20)

    @field_validator("generatedAtUtc")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("generatedAtUtc must include a timezone")
        return value.astimezone(timezone.utc)


class CommunityContextItem(BaseModel):
    """Minimal, anonymized community observation summary. No IDs, no coordinates, no photos, no free text."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    reportType: Literal[
        "LANDSLIDE",
        "FALLEN_TREE",
        "FLOODING",
        "DAMAGED_BRIDGE",
        "BLOCKED_PATH",
        "ROAD_DAMAGE",
        "ANIMAL_ON_PATH",
        "OTHER",
    ]
    createdDate: str = Field(min_length=10, max_length=10)
    animalContext: Literal["LOOSE_ANIMAL", "RISK_BEHAVIOR", "TEMPORARY_CROSSING", "OTHER"] | None = None

    @field_validator("createdDate")
    @classmethod
    def validate_date(cls, value: str) -> str:
        try:
            datetime.strptime(value, "%Y-%m-%d")
        except ValueError as exc:
            raise ValueError("createdDate must be YYYY-MM-DD") from exc
        return value


class CommunityContextInput(BaseModel):
    """Explicit per-query consented community context. Never persisted, never automatic."""

    model_config = ConfigDict(extra="forbid")

    authorized: Literal[True]
    items: list[CommunityContextItem] = Field(min_length=1, max_length=5)


class AiAskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question: str = Field(min_length=3, max_length=1000)
    context: AiContextInput
    communityContext: CommunityContextInput | None = None

    @field_validator("question")
    @classmethod
    def non_blank_question(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("question cannot be blank")
        return value.strip()


class AiSourceReference(BaseModel):
    source_name: str
    entity: str
    information_type: str
    product: str
    source_date: str | None
    reference_id: str
    url: str | None


class AiAnswer(BaseModel):
    status: Literal["ok", "unavailable", "error"]
    answer: str
    sources: list[AiSourceReference]
    data_timestamp: str | None
    limitations: list[str]
    insufficient_evidence: bool
    generated_at: str


class AiStatusResponse(BaseModel):
    status: Literal["available", "unavailable"]
    provider_configured: bool


def _source_references(
    indicators: list[AiIndicatorInput], used_ids: set[str], locale: str
) -> list[AiSourceReference]:
    references: list[AiSourceReference] = []
    seen: set[tuple[str, str]] = set()
    is_es = locale == "es"

    for item in indicators:
        if item.indicatorId not in used_ids:
            continue

        # Source attribution comes exclusively from the server-side catalog,
        # never from the client-supplied `source` field.
        source_keys = SOURCE_CATALOG.get(item.indicatorId)
        if not source_keys:
            continue

        for source_key in source_keys:
            meta = _SOURCE_META[source_key]
            key = (meta["source_name"], item.indicatorId)
            if key in seen:
                continue
            references.append(
                AiSourceReference(
                    source_name=meta["source_name"],
                    entity=meta["entity"],
                    information_type=meta["information_type_es"] if is_es else meta["information_type_en"],
                    product=item.label,
                    source_date=meta.get("source_date") or item.sourceDate,
                    reference_id=f"{item.indicatorId}:{meta['reference_id_suffix']}",
                    url=meta["url"],
                )
            )
            seen.add(key)

    return references


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _error_answer(status_value: Literal["unavailable", "error"], locale: str) -> AiAnswer:
    if locale == "en":
        answer = (
            "A response could not be obtained from the AI provider."
            if status_value == "unavailable"
            else "A response could not be obtained from the AI provider."
        )
        limits = ["This service does not assess emergencies, risk, safety, or path passability."]
    else:
        answer = "No se pudo obtener una respuesta del proveedor de IA."
        limits = ["Este servicio no evalúa emergencias, riesgo, seguridad ni transitabilidad."]

    return AiAnswer(
        status=status_value,
        answer=answer,
        sources=[],
        data_timestamp=None,
        limitations=limits,
        insufficient_evidence=True,
        generated_at=_utc_now(),
    )


def _build_community_context(community: CommunityContextInput | None, locale: str) -> dict[str, object] | None:
    if community is None:
        return None
    # Only minimal, anonymized summaries. No IDs, coordinates, photos, or free text.
    return {
        "authorizedForThisQueryOnly": True,
        "notice": (
            "Observaciones comunitarias no verificadas, compartidas voluntariamente para esta consulta. No son hechos confirmados ni información oficial."
            if locale == "es"
            else "Unverified community observations voluntarily shared for this query. They are not confirmed facts or official information."
        ),
        "items": [
            {
                "reportType": item.reportType,
                "createdDate": item.createdDate,
                "animalContext": item.animalContext,
            }
            for item in community.items
        ],
    }


@router.get("/api/ai/status", response_model=AiStatusResponse)
async def ai_status() -> AiStatusResponse:
    configured = is_ai_configured()
    return AiStatusResponse(status="available" if configured else "unavailable", provider_configured=configured)


@router.post("/api/ai/ask", response_model=AiAnswer)
async def ask_baquiano(payload: AiAskRequest):
    locale = payload.context.locale
    context_dict = payload.context.model_dump(mode="json")
    community_context = _build_community_context(payload.communityContext, locale)

    try:
        model_result = await generate_ai_content(payload.question, context_dict, locale, community_context)
    except AiNotConfigured:
        result = _error_answer("unavailable", locale)
        return JSONResponse(status_code=503, content=result.model_dump())
    except AiProviderFailure:
        result = _error_answer("error", locale)
        return JSONResponse(status_code=502, content=result.model_dump())

    valid_ids = {indicator.indicatorId for indicator in payload.context.indicators}
    used_ids = {
        indicator_id
        for indicator_id in model_result["used_indicator_ids"]
        if indicator_id in valid_ids
    }
    insufficient = bool(model_result["insufficient_evidence"]) or not used_ids
    answer = model_result["answer"]
    if not used_ids:
        answer = (
            "No hay indicadores territoriales suficientes en el contexto para responder con evidencia."
            if locale == "es"
            else "The supplied context does not contain enough territorial indicators to answer with evidence."
        )

    limitations = [
        "Los indicadores proceden del contexto enviado por el dispositivo; el servidor no recalcula ni verifica independientemente sus valores."
        if locale == "es"
        else "Indicators come from the device-provided context; the server does not independently recalculate or verify their values.",
        "Los reportes comunitarios locales y sus fotografías se excluyen de la consulta al proveedor."
        if locale == "es"
        else "Local community reports and their photos are excluded from provider requests.",
        "La respuesta no es una evaluación de emergencia, riesgo, seguridad ni transitabilidad."
        if locale == "es"
        else "This answer is not an emergency, risk, safety, or path-passability assessment.",
    ]
    if community_context is not None:
        limitations.append(
            "Se incluyeron resúmenes comunitarios anonimizados autorizados para esta consulta; son observaciones no verificadas y no prueban hechos."
            if locale == "es"
            else "Anonymized community summaries authorized for this query were included; they are unverified observations and do not prove facts."
        )
    for indicator in payload.context.indicators:
        if indicator.indicatorId in used_ids and indicator.limitations not in limitations:
            limitations.append(indicator.limitations)

    result = AiAnswer(
        status="ok",
        answer=answer,
        sources=_source_references(payload.context.indicators, used_ids, locale),
        data_timestamp=payload.context.generatedAtUtc.isoformat().replace("+00:00", "Z"),
        limitations=limitations,
        insufficient_evidence=insufficient,
        generated_at=_utc_now(),
    )
    return result
