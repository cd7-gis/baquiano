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
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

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
    )


app = FastAPI(title="BAQUIANO Community API", version="0.1.0")
app.state.repository = ReportRepository()
app.include_router(ai_router)

origins = [
    origin.strip()
    for origin in os.environ.get(
        "BAQUIANO_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Idempotency-Key"],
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


@app.post("/api/v1/reports", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    response: Response,
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> ReportResponse:
    body = payload.model_dump(mode="json", exclude_none=True)
    stored, created, compatible = repository.insert_idempotent(body)
    if not created and compatible:
        response.status_code = status.HTTP_200_OK
        return to_response(stored)
    if not created:
        raise HTTPException(status_code=409, detail="el UUID ya existe con contenido diferente")
    return to_response(stored)


@app.get("/api/v1/reports/{report_id}", response_model=ReportResponse)
def get_report(
    report_id: UUID,
    repository: Annotated[ReportRepository, Depends(get_repository)],
) -> ReportResponse:
    report = repository.get(str(report_id))
    if not report:
        raise HTTPException(status_code=404, detail="reporte no encontrado")
    return to_response(report)


@app.get("/api/v1/reports", response_model=ReportPage)
def list_reports(
    repository: Annotated[ReportRepository, Depends(get_repository)],
    limit: int = Query(default=50, ge=1, le=100),
    cursor: str | None = None,
    bbox: str | None = None,
    verificationStatus: Literal["UNVERIFIED"] | None = None,
    receivedAfter: str | None = None,
) -> ReportPage:
    rows = repository.list(
        limit=limit,
        verification_status=verificationStatus,
        received_after=receivedAfter,
        bbox=parse_bbox(bbox),
        cursor=decode_cursor(cursor),
    )
    has_more = len(rows) > limit
    visible = rows[:limit]
    return ReportPage(
        items=[to_response(report) for report in visible],
        nextCursor=encode_cursor(visible[-1]) if has_more and visible else None,
    )
