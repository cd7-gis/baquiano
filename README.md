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
- **Local persistence:** IndexedDB `baquiano` v3 (`community_reports`, `report_media`, `deleted_reports`). Reports are kept offline and created as `PENDING_LOCAL` + `UNVERIFIED`. At most one optional local photo per report; photos are not sent to backend.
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
- Backend tests: `python -m pytest backend/tests -q` (75 pass, 1 Starlette deprecation warning).
- F6 end-to-end probe against real uvicorn + temporary SQLite: 15/15 checks (201 create, idempotent 200 retry, 422 rejection of local-only fields, `vite preview` CORS).
- Real-browser probe (Chrome 159 headless over CDP) against the production build: 48/48 checks (startup, map, layers, form, report with photo, persistence, joint delete, PWA, offline, reconnect, AI unavailable, mobile).
- Production build: `npm run build` passes (Vite PWA generated; chunk-size warning only).
- Backend smoke: `GET /api/v1/health` OK; `GET /api/ai/status` returns unavailable without provider.
- `git diff --check`: no whitespace errors in current changes (Windows CRLF warnings only).

## Not verified / pending

- Human visual confirmation of the legend sheet on a real mobile device: DOM measurements show 390 px with no horizontal overflow, but the headless mobile capture does not paint the panel header where layout places it.
- Remote delete synchronized: the backend exposes `DELETE /api/v1/reports/{id}` with tombstone (requires auth when `BAQUIANO_AUTH_ENABLED=true`). Deletions propagate between devices via `GET /api/v1/reports/deleted`.
- Explicit per-report authorization before transmission: pending reports are sent automatically when a backend is configured and the device is online.
- Real AI provider activation and real-provider test (requires authorized credentials).
- F7-1 territorial context panel and any external-layer ingestion requiring license/terms confirmation.
- Authentication/authorization: implemented and optional (enable with `BAQUIANO_AUTH_ENABLED=true`). Requires provisioning the first user with `backend/scripts/create_first_user.py`. Public deployment/HTTPS, photo sync.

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

## F5.3/F5.4 — Authentication, authorization, and data protection (implemented, not enabled by default)

The backend includes real authentication (PBKDF2-HMAC-SHA256 for passwords, HMAC-SHA256 tokens with constant-time comparison, login rate limiting, 900 s TTL) and authorization by ownership (`owner_id`) or role. It is available behind `BAQUIANO_AUTH_ENABLED=true` and **not enabled by default**: when disabled, behavior is identical to the current prototype (no auth).

### Backend environment variables

| Variable | Default | Description |
|---|---|---|
| `BAQUIANO_AUTH_ENABLED` | `false` | Enables protected mode (auth required on report endpoints). |
| `BAQUIANO_AUTH_SECRET` | *(required if enabled=true)* | Secret to sign and verify access tokens. |
| `BAQUIANO_AUTH_ACCESS_TTL_SECONDS` | `900` | Access token lifetime in seconds. |

### Authentication and report endpoints

- `POST /auth/login`: authenticates user and issues a token (429 with `Retry-After: 300` after 5 failures in 300 s).
- `POST /api/v1/reports`: requires auth; assigns `owner_id` from the authenticated user; returns 409 if an active tombstone exists for that UUID.
- `GET /api/v1/reports`: requires auth; filters by `owner_id` unless a moderation role with global permission.
- `GET /api/v1/reports/{id}`: requires auth; 401 without session, 403 if the report belongs to another user and no global role.
- `DELETE /api/v1/reports/{id}`: requires auth; writes an idempotent tombstone (logical delete, no immediate physical deletion); 403 if it belongs to another user.
- `GET /api/v1/reports/deleted`: requires auth; lists tombstones known to the server for delete synchronization.

### Frontend

- Login screen (`src/components/LoginForm.tsx`) with username and password; token stored in `localStorage` and sent as `Authorization: Bearer <token>` in sync requests when present.
- "Sign out" button in the header that discards the token without deleting local data.
- Tombstone synchronization: the frontend fetches `GET /api/v1/reports/deleted`, locally filters reports deleted on the server, and removes them from IndexedDB; it also attempts to confirm pending local tombstones via `DELETE`.
- `src/lib/auth.ts`: `readToken`, `writeToken`, `clearToken`, and `login()`.

### Provisioning the first user

There is no public registration (`POST /auth/register` does not exist). The first administrator is created locally with `backend/scripts/create_first_user.py`:

```powershell
# PowerShell
$env:BAQUIANO_DB_PATH = "C:\ruta\a\baquiano.db"
$env:BAQUIANO_AUTH_ENABLED = "true"
$env:BAQUIANO_AUTH_SECRET = "secreto-de-almenos-16-caracteres"
python backend/scripts/create_first_user.py
```

```bash
# bash/sh
export BAQUIANO_DB_PATH="/ruta/a/baquiano.db"
export BAQUIANO_AUTH_ENABLED="true"
export BAQUIANO_AUTH_SECRET="secreto-de-almenos-16-caracteres"
python backend/scripts/create_first_user.py
```

The script prompts for email and password interactively (password hidden via `getpass`), validates password strength, hashes with PBKDF2-HMAC-SHA256, and creates the user with `admin` role. No credentials are stored in the repository.

Then sign in:

```bash
curl -X POST http://127.0.0.1:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "TU_EMAIL", "password": "TU_CONTRASENA"}'
```

### Prototype mode vs protected mode

| Aspect | `BAQUIANO_AUTH_ENABLED=false` (default) | `BAQUIANO_AUTH_ENABLED=true` |
|---|---|---|
| `POST /api/v1/reports` | Public, no auth | Requires token; assigns `owner_id` |
| `GET /api/v1/reports/{id}` | Public, no auth | Requires token; validates ownership |
| `GET /api/v1/reports` | Public, no auth | Requires token; filters by owner |
| `DELETE /api/v1/reports/{id}` | Not exposed | Requires token; writes tombstone |
| `GET /api/v1/reports/deleted` | Not exposed | Requires token; lists tombstones |
| Local reports behavior | Same as prototype | Same as prototype (IndexedDB local) |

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

-------------------------------------------------------------------------------------------------------------------------------------------------------------------

# BAQUIANO

> English version: [README.en.md](README.en.md)

PWA cartográfica comunitaria (bilingüe ES/EN) para documentar caminos rurales, visualizar infraestructura territorial y registrar obstáculos georreferenciados en el contexto de **Medellín** y **San Antonio de Prado** (**El Salado** como área piloto provisional).

> **Aviso fundamental:** BAQUIANO **no** es un navegador convencional ni certifica la transitabilidad, seguridad o acceso público de ninguna vía. Todo dato se presenta con su procedencia, fecha y limitaciones explícitas.

---

## Aviso institucional y alcance del prototipo

BAQUIANO es un prototipo independiente desarrollado como proyecto estudiantil para participar en **Cosmo Hacks 2026**. No es un producto, aplicación, servicio ni programa oficial de la Alcaldía de Medellín ni de ninguna entidad gubernamental. No está afiliado, patrocinado ni avalado por organismos públicos. Las entidades oficiales mencionadas (DAGRD, SIATA, SGC, IDEAM, SIAC, GeoMedellín, DANE) se identifican únicamente como fuentes de información cuando corresponde.

BAQUIANO **no** es un sistema oficial de emergencias, no certifica la transitabilidad de caminos, no determina el riesgo de una vivienda o vía, no emite alertas propias y no sustituye evaluaciones técnicas de campo. Los reportes comunitarios son observaciones aportadas por usuarios y no están verificados automáticamente. Los datos oficiales conservan su fuente, fecha y condiciones de uso. Los registros sintéticos de desarrollo y pruebas están aislados y etiquetados como ficticios; no se confunden con reportes reales.

## Usuarios destinatarios y tema del hackathon

- **Usuarios:** comunidad educativa, residentes rurales y urbanos de Medellín y San Antonio de Prado que necesitan documentar caminos rurales, obstáculos georreferenciados y condiciones de infraestructura territorial.
- **Tema:** Tech for Student & Community Life — tecnología para la vida comunitaria y estudiantil, con enfoque en participación ciudadana, documentación de infraestructura rural y acceso a información territorial con procedencia clara.

---

## Ejecución local

Requisitos: Node.js (`v20+`, probado con `v26.13.0`) y `npm`.

```bash
npm install
npm run dev
```

Pruebas y compilación:

```bash
node --test tests
python -m pytest backend/tests -q
npm run build
```

`node --test tests` ejecuta 63 pruebas en 7 archivos: modelo de reporte,
validación de fotografías, borrado conjunto con IndexedDB en memoria,
sincronización, cartografía, estadísticas territoriales y paridad ES/EN.

Las sondas `tests/_f6_e2e_probe.mjs` y `tests/_f9_browser_probe.mjs` no forman
parte de esa batería porque necesitan servicios reales (backend FastAPI y un
navegador con puerto de depuración). Su procedimiento está descrito en
«Validación en navegador real» más abajo.

## Arquitectura y ejecución integrada

- **Frontend:** React + TypeScript + Vite + Leaflet. `src/App.tsx` coordina
  carga territorial, mapa, reportes locales y sincronización opcional.
- **Persistencia local:** IndexedDB `baquiano` v3, stores `community_reports`, `report_media`, `deleted_reports`
  (`keyPath: 'id'`) y `report_media` (`keyPath: 'reportId'`). Los reportes se
  conservan sin conexión y se crean con `PENDING_LOCAL` y `UNVERIFIED`. Cada
  reporte puede tener como máximo una fotografía local opcional, almacenada en
  `report_media` y no transmitida al backend.
- **Backend:** FastAPI + SQLite en `backend/`. El servidor confirma una subida
  como `SYNCED`, pero eso no significa verificación en terreno.

Terminal del backend:

```powershell
$env:BAQUIANO_DB_PATH = "C:\ruta\a\baquiano.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Para conectar el frontend durante desarrollo:

```powershell
$env:VITE_BAQUIANO_API_BASE = "http://127.0.0.1:8000"
npm run dev
```

Sin `VITE_BAQUIANO_API_BASE`, el frontend solo usa el backend local por defecto
cuando se abre desde `localhost`. Usar `VITE_BAQUIANO_API_BASE=disabled` para
desactivar la sincronización.

## Offline y sincronización comunitaria

El shell PWA y los recursos territoriales configurados en Workbox pueden quedar
disponibles offline. Las teselas de OpenStreetMap usan `NetworkOnly` y pueden
desaparecer sin conexión; esto es deliberado. Los reportes locales continúan
leyéndose y guardándose en IndexedDB.

F6 implementa subida y descarga opcionales mediante FastAPI. Un reporte local
permanece `PENDING_LOCAL` hasta una confirmación válida del servidor; después
puede quedar `SYNCED`. `SYNCED` y `UNVERIFIED` son dimensiones distintas:
sincronizar no verifica el contenido en terreno. Los errores de red conservan
el registro local y los UUID evitan duplicados.

La validación manual offline del navegador, incluida la persistencia tras cerrar
y reabrir, debe ejecutarse en Chrome; no se considera verificada solo por pasar
el build o las pruebas automatizadas.

---

## FUENTES DE DATOS Y PROCEDENCIA

### A. OpenStreetMap (Overpass API)

- **Licencia:** Open Database License (**ODbL 1.0**) — [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright)
- **Atribución obligatoria:** `© OpenStreetMap contributors · ODbL 1.0`
- **Caminos exploratorios (`public/data/osm-exploratory.json`):**
  - Consulta reproducible: `queries/overpass_exploratory_sap.ql` (`way["highway"~"^(path|track|footway|bridleway|steps|unclassified)$"](6.15,-75.75,6.30,-75.55)`).
  - Snapshot OSM: `2026-12-24T00:57:36Z` (`12.919` vías, `9.143.564` bytes, `SHA-256: 15289e5776f4c509176b71666d992d39295d2842611a5faa8ea589531dc0124f`).
  - Estado de integridad: `INTEGRITY_NOT_DEMONSTRATED` (no se ejecutó contraste `out count`).
- **Equipamientos, puentes y vados (`public/data/sap-equipments.json`):**
  - Consulta reproducible: `queries/overpass_sap_equipments.ql` (bbox técnico `6.15,-75.72,6.30,-75.58`).
  - Snapshot OSM: `2026-12-24T04:01:35Z` (`1.545` elementos: `637` educación, `105` salud, `732` puentes, `71` vados; `908.037` bytes, `SHA-256: ae123283e1ce0442b21953702e6e1290b439c5f861780acc46d6c09420572ee6`).
  - Estado de integridad: `INTEGRITY_COUNT_MATCHED` (contrastado contra `out count`: `1.545 === 1.545`).

### B. GeoMedellín (Alcaldía de Medellín)

Portal oficial: [medellin.gov.co/geomedellin](https://www.medellin.gov.co/geomedellin/) · Datos Abiertos: [medellin.gov.co/geomedellin/datosAbiertos](https://www.medellin.gov.co/geomedellin/datosAbiertos).
*(La descarga oficial de archivos vectoriales en GeoMedellín se realiza de forma interactiva desde el portal web mediante el servicio de datos abiertos `ServiciosPlaneacion/getopendata`; el catálogo CSW antiguo `/giscatalogacion/api/records` devolvió HTTP 500 durante la verificación.)*

| Conjunto | Código | Entidad / Fuente | Fecha original | Licencia verificada | CRS origen → salida | Derivado local (`public/data/territorial/`) |
|---|---|---|---|---|---|---|
| Comunas y corregimientos (`limite_catastral_de_comun.shp`) | `OD1043_83166` | Alcaldía de Medellín — Subsecretaría de Catastro | `2025-04-19` | `PUBLIC_ACCESS_LICENSE_UNCONFIRMED` *(ambigüedad histórica CC BY / CC BY-SA y restricción de transferencia; no redistribuir)* | `EPSG:9377 → 4326` | `comunas-corregimientos.json` (21 polígonos, simplificado 12 m) |
| Barrios y veredas (`barrios_y_veredas_mr.shp`) | `OD234_42850` | Alcaldía de Medellín — DAP | `2014-12-17` | **CC BY-SA 4.0** (`VERIFIED_LICENSE_WITH_CONDITIONS`) | `EPSG:9377 → 4326` | `barrios-veredas.json` (332 polígonos, simplificado 10 m) |
| Red hídrica (`red_hidrica_mr.shp`) | `OD249_19767` | Alcaldía de Medellín — DAP | `2014-12-17` | **CC BY-SA 4.0** (`VERIFIED_LICENSE_WITH_CONDITIONS`) | `EPSG:9377 → 4326` | `red-hidrica.json` (817 trazos, simplificado 12 m) |
| Jerarquía vial (`jerarquia_vial_mr.shp`) | `OD255_29324` | Alcaldía de Medellín — DAP | `2014-12-17` | **CC BY-SA 4.0** (`VERIFIED_LICENSE_WITH_CONDITIONS`) | `EPSG:9377 → 4326` | `malla-vial.json` (1.030 tramos, simplificado 8 m) |

Atribución requerida para los conjuntos DAP (`CC BY-SA 4.0`):
*Distrito Especial de Ciencia, Tecnología e Innovación de Medellín — GeoMedellín — Departamento Administrativo de Planeación.*

### C. DANE (Marco Geoestadístico Nacional 2024)

- **Conjunto:** `MGN2024_MPIO_POLITICO.zip` (`MGN_ADM_MPIO_GRAFICO.shp`, versión 2024 / metadato `2025-02-26`).
- **Portal oficial de descarga:** [geoportal.dane.gov.co/servicios/descarga-y-metadatos/datos-geoestadisticos/](https://geoportal.dane.gov.co/servicios/descarga-y-metadatos/datos-geoestadisticos/)
- **Servicio REST oficial (capa Municipio):** `https://geoportal.dane.gov.co/mparcgis/rest/services/MGN2024/Serv_CapasMGN_2024/MapServer/317`
- **Uso en BAQUIANO:** contexto departamental de **Antioquia** (`dpto_ccdgo = '05'`, `125` municipios filtrados de `1.121` nacionales; Medellín `05001` resaltado), separado de los datos de GeoMedellín.
- **CRS:** `EPSG:4326 → 4326` (simplificación topológica `0.0002°` Medellín, `0.0008°` resto de Antioquia).
- **Licencia y atribución:** `VERIFIED_LICENSE_WITH_CONDITIONS` — uso libre no comercial con cita textual obligatoria: *Fuente: Departamento Administrativo Nacional de Estadística (DANE) — MGN 2024*.

### D. Datos comunitarios

- Reportes georreferenciados creados manualmente por usuarios desde la interfaz (`Crear reporte`).
- **Almacenamiento:** local en **IndexedDB** (`baquiano` v3, stores `community_reports`, `report_media`, `deleted_reports`)
- **Fotografías:** una opcional por reporte, en `report_media`, asociada por `reportId`. Entrada JPEG, PNG o WebP hasta 10 MB; se re-encoda a JPEG, máximo 1600 px y 300 KB almacenados, y se eliminan metadatos EXIF mediante canvas. No se incluyen en el payload de F6 ni se sincronizan al servidor.
- **Sincronización opcional:** FastAPI mediante `VITE_BAQUIANO_API_BASE`; no sustituye el almacenamiento local ni transporta fotografías.
- **Estados:** `PENDING_LOCAL` indica pendiente en el dispositivo, `SYNCED` confirma recepción del servidor y `UNVERIFIED` indica que no existe verificación en terreno.
- Los reportes comunitarios no equivalen a información oficial.

### E. Datos ilustrativos

- `public/data/demo-data.json`: 3 geometrías ficticias apagadas por defecto (`2 · Ejemplos ilustrativos`), etiquetadas inequívocamente como inventadas y nunca mezcladas con OSM ni con análisis descriptivos.

---


## Arquitectura (resumen)

- Frontend: React + TypeScript + Vite + Leaflet (`src/`), PWA con Workbox.
- Persistencia local: IndexedDB `baquiano` v3 (`community_reports`, `report_media`, `deleted_reports`), offline-first.
- Backend opcional: FastAPI + SQLite (`backend/`) para sync de reportes y endpoints IA.
- IA F8: solo contexto territorial permitido (allowlist), sin simulación; proveedor real no activado por defecto.
- Diagramas técnicos detallados: `docs/BLUEPRINT_TECNICO_F9.md`.

## F8 — Asistente territorial (IA contextual)

Estado: **implementado en código / no activado con proveedor real** (sin credencial configurada en este entorno). No se simulan respuestas de IA.

- UI: panel "Asistente territorial" integrado al mapa (`src/components/AiAssistantPanel.tsx`), bilingüe ES/EN, con fuentes, fecha de datos, limitaciones y estado de evidencia insuficiente.
- Contexto: solo 11 indicadores territoriales permitidos (`src/lib/aiContext.ts` + `src/lib/aiAssistant.ts`). Se excluye `community_reports_local_count`.
- Consentimiento comunitario: desactivado por defecto y por consulta. Si se autoriza, se envía solo resumen mínimo anonimizado (tipo + fecha, opcional contexto animal) de hasta 5 reportes seleccionados; nunca fotos, coordenadas, IDs, descripciones ni datos personales.
- Backend: `GET /api/ai/status`, `POST /api/ai/ask` (FastAPI). Validación por allowlist, catálogo de fuentes del servidor, timeout, rate limit, HTTPS obligatorio salvo localhost, sin reintentos automáticos, sin logging de claves.
- Offline/online: sin conexión no se generan respuestas IA; el mapa y datos locales siguen disponibles. Al volver la conexión el usuario decide enviar.
- Sin proveedor configurado: responde `unavailable` (503) con mensaje neutral.

Variables de entorno backend: `BAQUIANO_AI_ENABLED`, `BAQUIANO_AI_PROVIDER`, `BAQUIANO_AI_BASE_URL`, `BAQUIANO_AI_API_KEY`, `BAQUIANO_AI_MODEL`, `BAQUIANO_AI_TIMEOUT_SECONDS`, `BAQUIANO_AI_RATE_LIMIT_PER_MINUTE`.

Documentación técnica: `docs/FASE_8_IA_CONTEXTUAL.md`.

## F7 — Evaluación de fuentes para contexto territorial

Estado: evaluación técnica-documental completada; implementación pendiente de
decisión de cobertura/licencia y aprobación del Director. No se incorporaron
datos a la aplicación ni se añadieron dependencias.

Criterio: distinguir inventario, susceptibilidad, amenaza, riesgo y observación.
No usar datos sintéticos como oficiales. No predecir, diagnosticar ni certificar.

| Fuente | Cobertura / escala / fecha | Tipo de producto | Licencia / uso | Decisión para el piloto |
|---|---|---|---|---|
| SIRMED — DAGRD Medellín | Distrito de Medellín; San Antonio de Prado (comuna 80); API `https://www.medellin.gov.co/sirmed-api/api/v1`; datos 2010-2026 | Obras de mitigación, alarmas SIATA, inspecciones técnicas, escenarios, monitoreo/alertas | Distrito de Medellín; uso público por API; verificar condiciones de reutilización por endpoint | **Confirmado con datos en SAP:** 7 obras de mitigación DAGRD (2010-2022, movimientos en masa, 100% ejecutadas); 4 alarmas SIATA con cámaras/pluviógrafos; no integrar como capa oficial sin resolver términos de reutilización. Contexto solo. |
| SGC — Mapas Departamentales de Amenazas / SIMMA | Antioquia; 1:100.000 y 1:500.000; v2 dic 2019; raster | Amenaza y susceptibilidad por movimientos en masa | Términos y condiciones de uso y propiedad intelectual propios; revisar antes de redistribuir | Contexto amplio, no inventario ni decisión de camino. No forzar ingesta; usar solo con atribución y términos aceptados. Consultas a capas retornan 499 Token Required. |
| DAGRD Medellín — Movimientos en Masa / Gestión de Riesgo / Monitoreo | Distrito de Medellín; SAP intersección verificada con límite oficial (VC_Limite_Politico_Admtivo/MapServer/1, OBJECTID=364, CRS 9377); metadato 2024-04-01 | Amenaza movimiento en masa (VA_DGRD/6: 2376 total, 409 en SAP oficial), zonas de riesgo (VC_Gestion_Riesgo/5: 736 total, 45 en SAP oficial), monitoreo geotécnico (VM_DAGRD/8: 68 total, 10 en SAP oficial) | Uso exclusivo para autoridades distritales; uso externo requiere autorización previa | Datos oficiales en SAP confirmados pero uso externo requiere autorización. No integrar sin autorización y cobertura. |
| SIATA — Repositorio de Datos / cámaras / monitoreo | AMVA/Medellín y cámaras en San Antonio de Prado (Montanita, El Salado, La Raya, Palo Blanco); series y cámaras; vigencia variable | Observación, monitoreo y alertas | Repositorio MVP: no para citas, informes institucionales ni publicaciones externas; derechos reservados; verificar términos por conjunto | **Confirmado en SAP vía SIRMED:** 4 estaciones/alarmas con coordenadas y cámaras (Salado-Paraíso, Santa Rita, Salado-Playas, Palo Blanco). Útil como contexto observacional, no como inventario o susceptibilidad. No redistribuir sin confirmar condiciones. |
| IDEAM — Geoportal / capas IDD | Nacional; raster 500 m y capa municipal; producto de amenaza/pronóstico; verificar fecha y metadatos | Amenaza/pronóstico, no inventario | Acceso libre y gratuito; licencia y condiciones por conjunto (atribución y posible compartir igual); confirmar antes de redistribuir | Contexto municipal/territorial posible. Layer `probabilidad_idd_joined` consulta Medellín (PROBABILID=0); raster `AMENAZA_IDD` no consultable como entidades. No usar como predicción de un camino. |
| SIAC — Portal de Datos Abiertos / catálogo / geoservicios | Múltiples entidades; `Am_MovMasa_` (DAPA) no verificado para Antioquia/SAP | Inventario/susceptibilidad según entidad | Variable por dataset: None, Custom, CC BY 4.0, CC BY-SA 4.0; revisar metadatos y licencia por capa | Portal de descubrimiento. Consultas retornan 499 Token Required. No hay conjunto Antioquia/SAP confirmado; no forzar integración. |
| DANE — MGN 2024 capa Municipio (317) | Antioquia, 125 municipios; versión 2024 | Límite político municipal | Acceso restringido: endpoint retorna 503 (sin autorización) | No accesible sin autorización. No integrar. |

### Propuesta de incremento funcional F7-1

Panel "Contexto territorial" en la ficha/lista de reportes y en el mapa, sin
activar capas oficiales por defecto. Debe mostrar el estado de cobertura por
fuente para San Antonio de Prado (SIRMED/DAGRD, SIATA, IDEAM, SGC, SIAC,
DANE MGN), con fuente, fecha, escala, licencia/atribución, limitaciones y
separación explícita entre observación comunitaria, dato oficial y dato
sintético. No calcular riesgo, no predecir, no alertar y no ingestar datos si
la licencia no lo permite. Primera versión como catálogo local de fuentes y
enlaces; capas WMS opcionales solo después de resolver términos. Pruebas:
catálogo, separación de fuentes, mensajes ES/EN, offline del catálogo y
ausencia de datos sin licencia.

### Evidencia F7 verificada (SIRMED API)

Fuente: `https://www.medellin.gov.co/sirmed-api/api/v1` (consultado, sin ingestar datos en BAQUIANO).

- `/obras`: 178 obras totales, 7 en San Antonio de Prado (comuna 80), todas DAGRD, fenómeno "Riesgo por Movimientos en masa", estado "Ejecutada", avance 100%, fechas 2010-2022. Ejemplo: "Obra de mitigación San Antonio de Prado 1" (2016, ~21.4M COP, Cabecera SAP).
- `/capas-monitoreo`: 43 registros de alarmas, 4 en SAP — Salado-Paraíso, Santa Rita, Salado-Playas (barrios El Salado/La Verde), Palo Blanco (barrio San Antonio de Prado), con coordenadas, códigos SIATA, pluviógrafos y cámaras (100637, 100789, 100942).
- `/obra-capas`: capa de obras con filtros por comuna, barrio, tipo de obra, fenómeno, estado, fecha, entidad ejecutora.
- `/inspecciones-tecnicas`: geovisor de inspecciones técnicas con fichas técnicas.
- `/monitoreo-alertas`: información de monitoreo y alertas tempranas.
- `/fenomenos` y `/escenarios-internos`: catálogo de fenómenos y escenarios de riesgo.


---

## Reproducibilidad y verificación de integridad

### Qué está automatizado y qué es manual hoy
- **Manual:** la descarga de los ZIP originales desde GeoMedellín (`datosAbiertos`) y Geoportal DANE (`MGN 2024`), y la ejecución puntual de las consultas Overpass `.ql`.
- **Automatizado (local con QGIS/GDAL):** la inspección, reproyección (`EPSG:9377 → EPSG:4326`), simplificación topológica, generación de GeoJSON en `public/data/territorial/`, clasificación espacial educativa y cálculo de `SHA-256` registrados en `manifests/MANIFEST.json`.
- **Política de archivos grandes y licencias pendientes:** `data/`, `public/data/osm-exploratory.json` y `public/data/territorial/` permanecen excluidos de Git (`.gitignore`). Ningún conjunto con licencia sin confirmar (`OD1043_83166`) o derivado mixto debe incluirse en una publicación pública sin resolver su licencia.

### Verificación de checksums (`SHA-256`)

```powershell
Get-FileHash public/data/osm-exploratory.json, public/data/sap-equipments.json, public/data/territorial/*.json -Algorithm SHA256
```

Todos los hashes esperados se encuentran documentados en `manifests/MANIFEST.json`.

Los archivos geoespaciales derivados de GeoMedellín y el snapshot OSM permanecen
excluidos de la publicación Git mientras su redistribución/licencia no esté
justificada de forma suficiente. La aplicación puede ejecutarse localmente con
ellos presentes en `public/data/`.

## Cosmo Hacks 2026 — Estado del prototipo

BAQUIANO se entrega como prototipo estudiantil independiente para Cosmo Hacks 2026. No se afirman puntuaciones, premios ni métricas inventadas. No se declara finalizada ninguna funcionalidad pendiente.

### Funcionalidades implementadas
- Mapa territorial con Leaflet (OpenStreetMap)
- PWA con Workbox y shell disponible offline
- Persistencia local en IndexedDB `baquiano` v3 (`community_reports`, `report_media`, `deleted_reports`)
- Reportes comunitarios georreferenciados (`Crear reporte`)
- Fotografías locales opcionales (F3G-2): una por reporte, re-encodo a JPEG ≤1600 px y ≤300 KB, EXIF eliminado, no sincronizadas
- Eliminación conjunta atómica de reporte + fotografía (`deleteReport` con transacción en ambos almacenes)
- Categoría "Animal en la vía" con contexto y tipo de animal
- Backend FastAPI + SQLite (F6): subida y descarga opcionales de reportes, sin fotografías
- Sincronización bidireccional opcional vía `VITE_BAQUIANO_API_BASE`
- Bilingüe ES/EN (`src/i18n/es.ts`, `src/i18n/en.ts`)

### Funcionalidades verificadas (local, esta rama)
- TypeScript (`tsc --noEmit`) y build de Vite pasan
- 63 pruebas frontend pasan (`node --test tests`, 7 archivos): modelo, media, eliminación conjunta con IndexedDB en memoria, contrato de sincronización, cartografía, estadísticas y paridad ES/EN
- 75 pruebas backend pasan (`python -m pytest backend/tests -q`): API de reportes + autenticación + autorización + IA (`/api/ai/status`, `/api/ai/ask`) con allowlist, consentimiento comunitario, límites y manejo de errores
- Sonda E2E F6 contra uvicorn real con SQLite temporal: 15/15 comprobaciones (alta 201, reintento idempotente 200, rechazo 422 de campos locales, CORS de `vite preview`)
- Sonda de navegador real (Chrome 159 headless + CDP) sobre el build de producción: 48/48 comprobaciones (arranque, mapa, capas, formulario, alta con foto, persistencia, borrado conjunto, PWA, offline, reconexión, IA no configurada, móvil)
- Smoke backend real local: `/api/v1/health` OK y `/api/ai/status` => `unavailable` sin proveedor (sin simulación)
- 8 URL únicas precacheadas por Workbox (el manifiesto declara 11 entradas porque `includeAssets` duplica iconos y manifiesto)
- `git diff --check` sin errores de whitespace en cambios actuales (solo advertencias CRLF de Windows)

### Funcionalidades pendientes
- Confirmación visual del panel de leyenda en un dispositivo móvil real: la medición DOM da 390 px sin desbordamiento horizontal, pero la captura móvil de Chrome headless no pinta el encabezado del panel donde el layout lo sitúa; requiere comprobación humana en móvil
- F7-1: panel "Contexto territorial" (catálogo local de fuentes oficiales, sin predicción, sin cálculo de riesgo, sin alertas, sin ingestión sin licencia)
- F8: activación con proveedor real (código implementado y validado localmente; falta credencial/configuración real autorizada y prueba real). Sin proveedor responde `unavailable` (sin simulación)
- Borrado remoto sincronizado: el backend expone `DELETE /api/v1/reports/{id}` con tombstone (requiere auth cuando `BAQUIANO_AUTH_ENABLED=true`). Los borrados se propagan entre dispositivos mediante `GET /api/v1/reports/deleted`.
- Autorización explícita por reporte antes de transmitir: hoy los pendientes se envían de forma automática con backend configurado y conexión.
- Autenticación y autorización de usuarios: implementadas y opcionales (activar con `BAQUIANO_AUTH_ENABLED=true`). Requieren provisionar el primer usuario con `backend/scripts/create_first_user.py`.
- Despliegue público y HTTPS
- Fotografías sincronizadas

### Uso de herramientas de IA durante el desarrollo

Se utilizaron asistentes de IA (incluido Kilo/Codex) para: exploración de código, sugerencia de implementaciones, revisión de tipos TypeScript, redacción de pruebas, generación de scripts de consulta a servicios geoespaciales y redacción de documentación. Toda la implementación fue revisada, ejecutada y verificada localmente. BAQUIANO incluye un asistente territorial (F8) implementado en código, pero **no activado** con proveedor/credencial real en este entorno; sin configuración responde `unavailable` (sin simulación).

---

## Validación en navegador real (F9)

Método: Chrome 159 (`--headless=new`) con puerto de depuración, perfil temporal y
el WebSocket CDP nativo de Node (sin Playwright ni dependencias nuevas), sobre el
build de producción servido por `vite preview` y contra un backend uvicorn con
SQLite en `%TEMP%`. Todos los reportes creados se identifican como «PRUEBA F9» y
viven solo en ese perfil temporal; no se modificó ningún dato local.

```powershell
# 1) backend aislado
set "BAQUIANO_DB_PATH=%TEMP%\baquiano_f9_browser.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

# 2) build + preview
npm run build
npm run preview -- --port 4180 --strictPort

# 3) Chrome con depuración
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --remote-debugging-port=9333 --user-data-dir="%TEMP%\baquiano_f9_chrome" about:blank

# 4) sonda (otra terminal)
set "BAQUIANO_APP=http://localhost:4180/"
set "BAQUIANO_API=http://127.0.0.1:8000"
node tests/_f9_browser_probe.mjs
```

Resultado: **48/48 comprobaciones OK**, sin excepciones no controladas. Cubre
arranque, mapa con controles/escala/norte, leyenda y capas, formulario y
validación, alta con fotografía, persistencia tras recargar, consulta,
eliminación conjunta de reporte y fotografía, estado vacío, service worker
activo, precache, recarga offline, datos cacheados sin conexión, alta offline,
persistencia en IndexedDB, reconexión con sincronización, ausencia de
duplicados, asistente de IA en estado no disponible y vista móvil 390×844.

Defecto encontrado y corregido en esta rama: al entrar en modo «elegir
ubicación» el contenedor del mapa perdía las clases de Leaflet
(`leaflet-container`, `leaflet-grab`, …) porque React reescribía `className`.
El modo se marca ahora con `data-selecting-location` y el `className` es
estable (`src/components/MapView.tsx`, `src/styles/app.css`).

Limitaciones de la sonda: Chrome headless no valida gestos táctiles reales,
lectores de pantalla ni la pintura exacta del panel de leyenda en móvil; eso
queda pendiente de comprobación humana en dispositivo.

## Configuración necesaria para producción (no ejecutada)

- **Frontend:** `VITE_BAQUIANO_API_BASE` con la URL HTTPS del backend. Sin la variable la sincronización solo se activa en `localhost`; `disabled` la desactiva.
- **Backend:** `BAQUIANO_DB_PATH` (ruta persistente), `BAQUIANO_CORS_ORIGINS` (orígenes exactos separados por comas; por defecto solo `localhost:5173/4173`), `BAQUIANO_RATE_LIMIT_PER_MINUTE` (60) y `BAQUIANO_AI_*` solo si se autoriza un proveedor real.
- **TLS:** el proyecto no configura HTTPS; debe terminarlo el proxy o la plataforma. El servicio de IA exige HTTPS salvo en localhost.
- **Secretos:** ninguna credencial vive en el repositorio; las claves de IA son variables de entorno del backend y no se registran en logs.
- **Almacenamiento:** SQLite local de MVP, sin copias de seguridad ni réplica; no sustituye una base gestionada.
- **IA:** sin `BAQUIANO_AI_API_KEY` y `BAQUIANO_AI_PROVIDER`, `/api/ai/ask` responde 503 `unavailable` y la interfaz lo muestra; no hay respuestas simuladas.

## F5.3/F5.4 — Autenticación, autorización y protección de datos (implementado, no activado por defecto)

El backend incluye autenticación real (PBKDF2-HMAC-SHA256 para contraseñas, tokens HMAC-SHA256 con comparación constante, rate limiting de login, TTL de 900 s) y autorización por propiedad (`owner_id`) o rol. Está disponible detrás de `BAQUIANO_AUTH_ENABLED=true` y **no está activado por defecto**: cuando está desactivado, el comportamiento es idéntico al prototipo actual (sin auth).

### Variables de entorno del backend

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `BAQUIANO_AUTH_ENABLED` | `false` | Activa el modo protegido (auth requerida en endpoints de reportes). |
| `BAQUIANO_AUTH_SECRET` | *(requerido si enabled=true)* | Secreto para firmar y verificar tokens de acceso. |
| `BAQUIANO_AUTH_ACCESS_TTL_SECONDS` | `900` | Tiempo de vida del token de acceso en segundos. |

### Endpoints de autenticación y reportes

- `POST /auth/login`: autentica usuario y emite token (429 con `Retry-After: 300` tras 5 fallos en 300 s).
- `POST /api/v1/reports`: requiere auth; asigna `owner_id` al usuario autenticado; devuelve 409 si existe un tombstone vigente para ese UUID.
- `GET /api/v1/reports`: requiere auth; filtra por `owner_id` salvo rol de moderación con permiso global.
- `GET /api/v1/reports/{id}`: requiere auth; 401 sin sesión, 403 si el reporte es ajeno y no hay rol global.
- `DELETE /api/v1/reports/{id}`: requiere auth; escribe un tombstone idempotente (borrado lógico, no físico inmediato); 403 si es ajeno.
- `GET /api/v1/reports/deleted`: requiere auth; lista los tombstones conocidos por el servidor para sincronización de borrados.

### Frontend

- Pantalla de login (`src/components/LoginForm.tsx`) con usuario y contraseña; el token se guarda en `localStorage` y se envía como `Authorization: Bearer <token>` en las peticiones de sincronización cuando existe.
- Botón "Cerrar sesión" en el header que descarta el token y vuelve a la pantalla de login.
- Sincronización de tombstones: el frontend obtiene `GET /api/v1/reports/deleted`, filtra localmente los reportes borrados en el servidor y los elimina de IndexedDB; también intenta confirmar tombstones locales pendientes mediante `DELETE`.
- `src/lib/auth.ts`: funciones `readToken`, `writeToken`, `clearToken` y `login()`.

### Modo prototipo vs modo protegido

| Aspecto | `BAQUIANO_AUTH_ENABLED=false` (default) | `BAQUIANO_AUTH_ENABLED=true` |
|---|---|---|
| `POST /api/v1/reports` | Público, sin auth | Requiere token; asigna `owner_id` |
| `GET /api/v1/reports/{id}` | Público, sin auth | Requiere token; valida propiedad |
| `GET /api/v1/reports` | Público, sin auth | Requiere token; filtra por propietario |
| `DELETE /api/v1/reports/{id}` | No expuesto | Requiere token; escribe tombstone |
| `GET /api/v1/reports/deleted` | No expuesto | Requiere token; lista tombstones |
| Comportamiento reportes locales | Igual al prototipo | Igual al prototipo (IndexedDB local) |

## Limitaciones temporales, espaciales y metodológicas

- **Vigencia temporal:** las capas locales de barrios/veredas, red hídrica y jerarquía vial corresponden al snapshot `2014-12-17`; comunas/corregimientos a `2025-04-19`; DANE MGN a `2024`; OSM al `2026-12-24` (UTC).
- **Fotografías (F3G-2):** se almacenan solo en el dispositivo, una por reporte, y no se sincronizan. La salida siempre es JPEG; una PNG transparente se compone sobre fondo blanco y pierde alfa. `capturedAt` es el tiempo de procesamiento, no una fecha EXIF original. Los límites son 10 MB de entrada, 1600 px máximos y 300 KB almacenados; si una imagen no cabe en 300 KB tras los niveles de calidad, la operación falla. La cuota y el comportamiento offline requieren verificación en navegador.
- **Cobertura espacial:** el paquete de caminos OSM (`6.15,-75.75,6.30,-75.55`) y el de equipamientos (`6.15,-75.72,6.30,-75.58`) son consultas técnicas exploratorias, **no** un inventario oficial completo de Medellín ni de Antioquia.
- **Clasificación educativa (rural / urbana / sin clasificación):** se calcula por intersección espacial exacta en `EPSG:9377` (`MAGNA-SIRGAS 2018 / Origen-Nacional`) entre los `637` elementos educativos OSM y los `332` polígonos sin simplificar de `barrios_y_veredas_mr.shp`. Representa únicamente **correspondencia espacial con cartografía de referencia**, **no** certifica ruralidad oficial ni funcionamiento de las instituciones.
- **Análisis descriptivo (F4):** las longitudes de la red OSM se estiman con fórmula geodésica **Haversine** sobre coordenadas `EPSG:4326` (WGS84). La ausencia de etiquetas (`name`, `surface`, `access`) indica falta de dato en OSM, no una condición física ni legal favorable o desfavorable.
- **Ampliación educativa y reconciliación municipal (D1-A / D1-B / D2):**
  - La adquisición educativa (`queries/overpass_medellin_education.ql`) se realizó sobre un BBOX técnico (`6.15, -75.72, 6.38, -75.47`), que **no es un límite administrativo oficial**.
  - Se conservaron íntegros los `436` establecimientos ubicados en municipios vecinos (`withinMedellin: false`), ocultos por defecto en la vista municipal y activables mediante control independiente.
  - La clasificación municipal (`975` dentro de Medellín: `69` rurales, `849` urbanos, `57` sin clasificación) utiliza el polígono oficial de Medellín (DANE `05001`) y polígonos de barrios y veredas con fecha de referencia `2014`, los cuales pueden no reflejar expansiones urbanas posteriores.
  - Un establecimiento sin clasificación no equivale a establecimiento inexistente.
  - Cuatro relaciones educativas OSM (`missingGeometryKeys`) no pudieron representarse por carecer de centro o geometría utilizable; no se fabricaron coordenadas.
  - OpenStreetMap es una fuente colaborativa (`osmBase` educativa `2026-12-18T16:12:51Z`) y no constituye un inventario oficial exhaustivo.
  - **Decisión de reconciliación F4:** `src/lib/networkStats.ts` y `src/components/StatsPanel.tsx` fueron modificados con autorización expresa del Director para separar los conteos municipales de Medellín (`975`) de los registros de municipios vecinos (`436`) y de las `4` relaciones sin geometría utilizable.
