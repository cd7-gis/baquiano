# BAQUIANO (English)

> Versión en español: [README.md](README.md)

Community cartographic PWA (Spanish/English UI) to document rural paths, visualize territorial infrastructure, and record georeferenced obstacles in the context of **Medellín** and **San Antonio de Prado** (**El Salado** as a provisional pilot area).

> **Core notice:** BAQUIANO is **not** a conventional navigator and does not certify passability, safety, or public access of any path. Every dataset is presented with provenance, date, and explicit limitations.

## Institutional notice and prototype scope

BAQUIANO is an independent student prototype developed for **Cosmo Hacks 2026**. It is not an official product, app, service, or program of Medellín City Hall or any government entity. It is not affiliated with, sponsored, or endorsed by public agencies. Official entities mentioned (DAGRD, SIATA, SGC, IDEAM, SIAC, GeoMedellín, DANE) are cited only as information sources where applicable.

BAQUIANO is **not** an official emergency system, does not certify path passability, does not determine risk for homes/roads, does not issue its own alerts, and does not replace field technical assessments. Community reports are user-contributed observations and are not automatically verified. Official data keeps its source, date, and use conditions. Development/test synthetic records are isolated and labeled as fictional.

## Intended users and hackathon theme

- **Users:** students/community members and rural/urban residents of Medellín and San Antonio de Prado who need to document rural paths, georeferenced obstacles, and territorial infrastructure conditions.
- **Theme:** Tech for Student & Community Life.

## Local run

Requirements: Node.js (`v20+`, tested with `v26.13.0`) and npm.

```bash
npm install
npm run dev
```

Backend (optional, from repo root):

```powershell
$env:BAQUIANO_DB_PATH = "C:\path\to\baquiano.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Frontend connected to local backend:

```powershell
$env:VITE_BAQUIANO_API_BASE = "http://127.0.0.1:8000"
npm run dev
```

Without `VITE_BAQUIANO_API_BASE`, the frontend only uses local backend by default when opened from localhost. `VITE_BAQUIANO_API_BASE=disabled` disables sync.

## Verification commands

```bash
node --test tests
python -m pytest backend/tests -q
npm run build
```

`node --test tests` runs 63 tests across 7 files (report model, photo
validation, joint delete with in-memory IndexedDB, sync contract, cartography,
territorial stats, ES/EN parity). `tests/_f6_e2e_probe.mjs` and
`tests/_f9_browser_probe.mjs` are real-service probes and are not part of that
suite; see "Real-browser validation" below.

## Architecture (real)

- **Frontend:** React + TypeScript + Vite + Leaflet (`src/App.tsx` coordinates map, local reports, optional sync, AI panel).
- **Local persistence:** IndexedDB `baquiano` v2 (`community_reports`, `report_media`). Reports are kept offline and created as `PENDING_LOCAL` + `UNVERIFIED`. At most one optional local photo per report; photos are not sent to backend.
- **Backend:** FastAPI + SQLite (`backend/`). Server confirms upload as `SYNCED`; `SYNCED` does **not** mean field-verified.
- **AI (F8):** `GET /api/ai/status`, `POST /api/ai/ask` with strict allowlist/context validation, server-side source catalog, per-query explicit community-context consent (minimal anonymized summary only), rate limit, timeout, no retries, no key logging. No real provider configured in this environment; endpoint returns `unavailable` (no simulation).

## Data sources and provenance

- **OpenStreetMap (Overpass API):** ODbL 1.0, © OpenStreetMap contributors. Exploratory paths and equipment snapshots are local artifacts; see Spanish README for hashes/queries.
- **GeoMedellín (Medellín City Hall):** local derived layers (communes/corregimientos, barrios/veredas, hydrography, road hierarchy) with source/date/license notes; some licenses require conditions / no redistribution.
- **DANE MGN 2024:** Antioquia municipal context; cite DANE MGN 2024; non-commercial conditions apply.
- **Community data:** user-created georeferenced reports in local IndexedDB; optional local photo (JPEG, max 10 MB input, re-encoded to <=1600px and <=300 KB, EXIF removed by canvas re-encode). Not official.
- **Illustrative data:** `public/data/demo-data.json` (fictional, off by default).

## F8 AI status (important)

- Implemented in code: UI panel, context builder allowlist, backend validation/service, tests, docs.
- **Not activated with a real provider:** no real credentials configured/used here. `/api/ai/status` reports unavailable when not configured.
- No simulated AI responses. No risk prediction, no emergency alerts, no passability/safety certification.

## F7 geospatial source evaluation

Technical/documentary evaluation completed; no official risk layers ingested into app by default. External source limitations remain (access/license/coverage/terms). See Spanish README and `docs/FASE_8_IA_CONTEXTUAL.md` / repo F7 notes for details.

## Verified locally (this branch)

- Frontend tests: `node --test tests` (63 pass, 7 files).
- Backend tests: `python -m pytest backend/tests -q` (43 pass, 1 Starlette deprecation warning).
- F6 end-to-end probe against real uvicorn + temporary SQLite: 15/15 checks (201 create, idempotent 200 retry, 422 rejection of local-only fields, `vite preview` CORS).
- Real-browser probe (Chrome 159 headless over CDP) against the production build: 48/48 checks (startup, map, layers, form, report with photo, persistence, joint delete, PWA, offline, reconnect, AI unavailable, mobile).
- Production build: `npm run build` passes (Vite PWA generated; chunk-size warning only).
- Backend smoke: `GET /api/v1/health` OK; `GET /api/ai/status` returns unavailable without provider.
- `git diff --check`: no whitespace errors in current changes (Windows CRLF warnings only).

## Not verified / pending

- Human visual confirmation of the legend sheet on a real mobile device: DOM measurements show 390 px with no horizontal overflow, but the headless mobile capture does not paint the panel header where layout places it.
- Remote delete: the backend exposes no `DELETE`, so a report deleted only on the device reappears on the next sync.
- Explicit per-report authorization before transmission: pending reports are sent automatically when a backend is configured and the device is online.
- Real AI provider activation and real-provider test (requires authorized credentials).
- F7-1 territorial context panel and any external-layer ingestion requiring license/terms confirmation.
- Authentication/authorization, public deployment/HTTPS, photo sync.

## Real-browser validation (F9)

Method: Chrome headless with remote debugging, a temporary profile and Node's
native CDP WebSocket (no Playwright, no new dependencies), against
`vite preview` and an isolated uvicorn + SQLite in `%TEMP%`. All created reports
are labelled "PRUEBA F9" and live only in that temporary profile.

```powershell
set "BAQUIANO_DB_PATH=%TEMP%\baquiano_f9_browser.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
npm run build
npm run preview -- --port 4180 --strictPort
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --remote-debugging-port=9333 --user-data-dir="%TEMP%\baquiano_f9_chrome" about:blank
set "BAQUIANO_APP=http://localhost:4180/"
set "BAQUIANO_API=http://127.0.0.1:8000"
node tests/_f9_browser_probe.mjs
```

Defect found and fixed in this branch: entering "pick a location" mode made
React rewrite the map container `className`, stripping Leaflet's classes
(`leaflet-container`, `leaflet-grab`, …). The mode is now marked with
`data-selecting-location` and `className` stays stable
(`src/components/MapView.tsx`, `src/styles/app.css`).

## Production configuration (not executed)

- Frontend: `VITE_BAQUIANO_API_BASE` with the backend HTTPS URL (`disabled` turns sync off).
- Backend: `BAQUIANO_DB_PATH`, `BAQUIANO_CORS_ORIGINS` (exact origins, defaults are localhost only), `BAQUIANO_RATE_LIMIT_PER_MINUTE`, and `BAQUIANO_AI_*` only with an authorized provider.
- TLS is not configured by this project; terminate it at the proxy/platform. The AI service requires HTTPS except on localhost.
- No credentials in the repository; AI keys are backend environment variables and are never logged.
- SQLite is MVP storage: no backups or replication.
- AI: without provider configuration `/api/ai/ask` returns 503 `unavailable` and the UI says so; no simulated answers.

## Limitations

- OSM is collaborative and incomplete; missing tags do not imply physical absence.
- GeoMedellín/DANE derived layers have date/license constraints; local redistribution may be restricted.
- Community reports are unverified observations.
- Photos are local-only and not synced.
- AI does not certify safety/risk/passability and is unavailable without real provider config.

## Security/privacy

- No secrets committed. AI keys must be backend env vars only.
- Community context sent to AI only with explicit per-query consent and minimal anonymized fields.
- No photos/coordinates/IDs/descriptions/personal data sent to AI provider.

## License / attribution

See source attributions in Spanish README and in-app provenance. OSM data © OpenStreetMap contributors (ODbL 1.0). Respect GeoMedellín/DANE license conditions.
