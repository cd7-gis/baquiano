from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class StoredReport:
    id: str
    type: str
    description: str | None
    latitude: float
    longitude: float
    created_at: str
    source: str
    verification_status: str
    server_received_at: str
    payload_hash: str
    animal_context: str | None
    animal_kind: str | None


def default_database_path() -> Path:
    configured = os.environ.get("BAQUIANO_DB_PATH")
    if configured:
        return Path(configured)
    return Path(__file__).resolve().parents[1] / "data" / "baquiano.db"


def canonical_payload(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def payload_hash(payload: dict[str, Any]) -> str:
    return hashlib.sha256(canonical_payload(payload).encode("utf-8")).hexdigest()


class ReportRepository:
    """SQLite repository kept behind a small interface for a future PostgreSQL adapter."""

    def __init__(self, path: Path | None = None) -> None:
        self.path = path or default_database_path()
        if self.path != Path(":memory:"):
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        return connection

    def _initialize(self) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS community_reports (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    description TEXT,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    created_at TEXT NOT NULL,
                    source TEXT NOT NULL,
                    verification_status TEXT NOT NULL,
                    server_received_at TEXT NOT NULL,
                    payload_hash TEXT NOT NULL
                )
                """
            )
            columns = {row[1] for row in connection.execute("PRAGMA table_info(community_reports)")}
            if "animal_context" not in columns:
                connection.execute("ALTER TABLE community_reports ADD COLUMN animal_context TEXT")
            if "animal_kind" not in columns:
                connection.execute("ALTER TABLE community_reports ADD COLUMN animal_kind TEXT")
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_reports_received
                ON community_reports (server_received_at DESC, id DESC)
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_reports_verification
                ON community_reports (verification_status)
                """
            )

    def get(self, report_id: str) -> StoredReport | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM community_reports WHERE id = ?", (report_id,)
            ).fetchone()
        return self._from_row(row) if row else None

    def insert_idempotent(self, payload: dict[str, Any]) -> tuple[StoredReport, bool, bool]:
        report_id = payload["id"]
        digest = payload_hash(payload)
        existing = self.get(report_id)
        if existing:
            return existing, False, existing.payload_hash == digest

        received = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO community_reports (
                    id, type, description, latitude, longitude, created_at,
                    source, verification_status, server_received_at, payload_hash,
                    animal_context, animal_kind
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    payload["type"],
                    payload.get("description"),
                    payload["latitude"],
                    payload["longitude"],
                    payload["createdAt"],
                    payload["source"],
                    "UNVERIFIED",
                    received,
                    digest,
                    payload.get("animalContext"),
                    payload.get("animalKind"),
                ),
            )
        stored = self.get(report_id)
        if stored is None:
            raise RuntimeError("report was inserted but could not be read back")
        return stored, True, True

    def list(
        self,
        *,
        limit: int,
        verification_status: str | None = None,
        received_after: str | None = None,
        bbox: tuple[float, float, float, float] | None = None,
        cursor: tuple[str, str] | None = None,
    ) -> list[StoredReport]:
        clauses: list[str] = []
        params: list[Any] = []
        if verification_status:
            clauses.append("verification_status = ?")
            params.append(verification_status)
        if received_after:
            clauses.append("server_received_at > ?")
            params.append(received_after)
        if bbox:
            south, west, north, east = bbox
            clauses.append("latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?")
            params.extend((south, north, west, east))
        if cursor:
            received, report_id = cursor
            clauses.append("(server_received_at < ? OR (server_received_at = ? AND id < ?))")
            params.extend((received, received, report_id))

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit + 1)
        with self._connect() as connection:
            rows = connection.execute(
                f"""
                SELECT * FROM community_reports
                {where}
                ORDER BY server_received_at DESC, id DESC
                LIMIT ?
                """,
                params,
            ).fetchall()
        return [self._from_row(row) for row in rows]

    @staticmethod
    def _from_row(row: sqlite3.Row) -> StoredReport:
        return StoredReport(
            id=row["id"],
            type=row["type"],
            description=row["description"],
            latitude=row["latitude"],
            longitude=row["longitude"],
            created_at=row["created_at"],
            source=row["source"],
            verification_status=row["verification_status"],
            server_received_at=row["server_received_at"],
            payload_hash=row["payload_hash"],
            animal_context=row["animal_context"] if "animal_context" in row.keys() else None,
            animal_kind=row["animal_kind"] if "animal_kind" in row.keys() else None,
        )
