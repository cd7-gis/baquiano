from __future__ import annotations

import os

from app.main import _parse_cors_origins


def test_cors_wildcard_is_rejected(monkeypatch) -> None:
    monkeypatch.setenv("BAQUIANO_CORS_ORIGINS", "https://example.org,*, http://localhost:4173")
    assert _parse_cors_origins() == ["https://example.org", "http://localhost:4173"]


def test_cors_empty_entries_filtered(monkeypatch) -> None:
    monkeypatch.setenv("BAQUIANO_CORS_ORIGINS", " , ,https://app.example.org,,")
    assert _parse_cors_origins() == ["https://app.example.org"]
