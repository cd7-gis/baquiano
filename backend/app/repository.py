from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .auth import User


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
    owner_id: str | None = None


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
            if "owner_id" not in columns:
                connection.execute("ALTER TABLE community_reports ADD COLUMN owner_id TEXT")
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 1
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS deleted_reports (
                    report_id TEXT PRIMARY KEY,
                    deleted_by TEXT,
                    deleted_at TEXT NOT NULL,
                    device_id TEXT,
                    version INTEGER NOT NULL DEFAULT 1,
                    sync_status TEXT NOT NULL DEFAULT 'PENDING_LOCAL'
                )
                """
            )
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

    def insert_idempotent(
        self, payload: dict[str, Any], owner_id: str | None = None
    ) -> tuple[StoredReport, bool, bool]:
        report_id = payload["id"]
        digest = payload_hash(payload)

        # Evitar reintroducir un reporte que tenga un tombstone de eliminación
        # vigente (evita que reaparezca tras sincronizar un borrado), incluso si
        # el registro físico aún existe en community_reports.
        tombstone = self.get_tombstone(report_id)
        if tombstone is not None:
            raise RuntimeError("no se puede recrear un reporte con eliminación registrada")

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
                    animal_context, animal_kind, owner_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    owner_id,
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
        owner_id: str | None = None,
    ) -> list[StoredReport]:
        clauses: list[str] = []
        params: list[Any] = []
        if verification_status:
            clauses.append("verification_status = ?")
            params.append(verification_status)
        if received_after:
            clauses.append("server_received_at > ?")
            params.append(received_after)
        if owner_id is not None:
            clauses.append("owner_id = ?")
            params.append(owner_id)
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

    def create_user(
        self,
        user_id: str,
        email: str,
        password_hash: str,
        role: str = "usuario",
        is_active: bool = True,
    ) -> User:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO users (id, email, password_hash, role, created_at, is_active)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    email,
                    password_hash,
                    role,
                    datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    1 if is_active else 0,
            ),
        )
        return self.get_user_by_id(user_id)

    def get_user_by_email(self, email: str) -> User | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM users WHERE email = ?", (email,)
            ).fetchone()
        return self._user_from_row(row) if row else None

    def get_user_by_id(self, user_id: str) -> User | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()
        return self._user_from_row(row) if row else None

    def verify_user_password(self, email: str, password: str) -> User | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, email, password_hash, role, is_active FROM users WHERE email = ?",
                (email,),
            ).fetchone()
        if row is None:
            return None
        from .auth import verify_password

        stored_hash = row["password_hash"]
        if not isinstance(stored_hash, str) or not verify_password(password, stored_hash):
            return None
        return User(
            id=row["id"],
            email=row["email"],
            role=row["role"],
            is_active=bool(row["is_active"]),
        )

    @staticmethod
    def _user_from_row(row: sqlite3.Row) -> User:
        return User(
            id=row["id"],
            email=row["email"],
            role=row["role"],
            is_active=bool(row["is_active"]),
        )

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
            owner_id=row["owner_id"] if "owner_id" in row.keys() else None,
        )

    def user_count(self) -> int:
        with self._connect() as connection:
            row = connection.execute("SELECT COUNT(*) AS c FROM users").fetchone()
        return int(row["c"]) if row else 0

    def create_tombstone(
        self,
        report_id: str,
        deleted_by: str | None,
        device_id: str | None = None,
        version: int = 1,
    ) -> None:
        """Crea un tombstone de eliminación. Idempotente: si ya existe, no falla."""
        deleted_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO deleted_reports (report_id, deleted_by, deleted_at, device_id, version, sync_status)
                VALUES (?, ?, ?, ?, ?, 'PENDING_LOCAL')
                ON CONFLICT(report_id) DO UPDATE SET
                    deleted_by = COALESCE(excluded.deleted_by, deleted_reports.deleted_by),
                    deleted_at = excluded.deleted_at,
                    device_id = COALESCE(excluded.device_id, deleted_reports.device_id),
                    version = excluded.version,
                    sync_status = deleted_reports.sync_status
                """,
                (report_id, deleted_by, deleted_at, device_id, version),
            )

    def get_tombstone(self, report_id: str) -> dict | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM deleted_reports WHERE report_id = ?", (report_id,)
            ).fetchone()
        if row is None:
            return None
        return {
            "report_id": row["report_id"],
            "deleted_by": row["deleted_by"],
            "deleted_at": row["deleted_at"],
            "device_id": row["device_id"],
            "version": row["version"],
            "sync_status": row["sync_status"],
        }

    def list_tombstones(self) -> list[dict]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM deleted_reports ORDER BY deleted_at DESC"
            ).fetchall()
        return [
            {
                "report_id": row["report_id"],
                "deleted_by": row["deleted_by"],
                "deleted_at": row["deleted_at"],
                "device_id": row["device_id"],
                "version": row["version"],
                "sync_status": row["sync_status"],
            }
            for row in rows
        ]

    def mark_tombstone_synced(self, report_id: str) -> None:
        with self._connect() as connection:
            connection.execute(
                "UPDATE deleted_reports SET sync_status = 'SYNCED' WHERE report_id = ?",
                (report_id,),
            )
