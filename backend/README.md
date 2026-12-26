# BAQUIANO Community API

Backend FastAPI local para recibir y consultar reportes comunitarios. La API no
está desplegada públicamente y no incluye autenticación de usuarios.

## Arquitectura

- `app/main.py`: FastAPI, validación Pydantic, CORS, rate limiting básico y
  endpoints HTTP.
- `app/repository.py`: persistencia SQLite e idempotencia por UUID.
- SQLite conserva reportes propios y campos opcionales de `animalContext` y
  `animalKind`; la ampliación es aditiva y no recrea la tabla.

## Ejecución

Desde `C:\Programacion\baquiano`:

```powershell
$env:BAQUIANO_DB_PATH = "C:\ruta\a\baquiano.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Si no se define `BAQUIANO_DB_PATH`, SQLite se crea en `backend/data/`. Para
pruebas, utilizar siempre una ruta temporal aislada.

Otras variables de entorno:

- `BAQUIANO_CORS_ORIGINS`: orígenes permitidos separados por comas. Por defecto
  solo `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`
  y `http://127.0.0.1:4173`. En producción debe indicarse el origen exacto del
  frontend; no se usa `*` y `allow_credentials` es `False`.
- `BAQUIANO_RATE_LIMIT_PER_MINUTE` (60) para `POST /api/v1/reports` y
  `BAQUIANO_AI_RATE_LIMIT_PER_MINUTE` (8) para `POST /api/ai/ask`.
- `BAQUIANO_AI_*`: ver `../docs/FASE_8_IA_CONTEXTUAL.md`. Sin configuración la IA
  responde `unavailable` (503), sin simulación.

## Endpoints

```text
GET  /api/v1/health
POST /api/v1/reports
GET  /api/v1/reports
GET  /api/v1/reports/{id}
```

`GET /api/v1/reports` admite `limit`, `cursor`, `bbox`, `verificationStatus` y
`receivedAfter`. El límite máximo es 100.

`POST /api/v1/reports` acepta las categorías existentes, incluida
`ANIMAL_ON_PATH`. Para esa categoría, `animalContext` es obligatorio y admite
`LOOSE_ANIMAL`, `RISK_BEHAVIOR`, `TEMPORARY_CROSSING` u `OTHER`. `animalKind` es
opcional y tiene un máximo de 40 caracteres.

## Contrato de sincronización

El frontend se configura con `VITE_BAQUIANO_API_BASE`, por ejemplo:

```powershell
$env:VITE_BAQUIANO_API_BASE = "http://127.0.0.1:8000"
```

El frontend mantiene los reportes en IndexedDB y envía los pendientes al
backend. El servidor devuelve `SYNCED` como confirmación de recepción. La
verificación permanece `UNVERIFIED`; recepción y verificación no son lo mismo.

El mismo UUID y contenido devuelve `200` sin duplicar. El mismo UUID con
contenido diferente devuelve `409 Conflict`. Los reportes antiguos sin campos
animales siguen siendo legibles.

## Pruebas

```powershell
python -m pytest backend/tests -q
```

`backend/tests/conftest.py` agrega `backend/` al `sys.path`, así que no hace
falta definir `PYTHONPATH`. La batería completa son 43 pruebas (API de reportes
e IA).

La sonda E2E de F6 se ejecuta contra un servidor real y una SQLite temporal:

```powershell
$env:BAQUIANO_DB_PATH = "$env:TEMP\baquiano_f6_probe.db"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8010
$env:BAQUIANO_API = "http://127.0.0.1:8010"
node tests/_f6_e2e_probe.mjs
```

La sonda no debe usar la base de datos real y sus archivos temporales deben
eliminarse al terminar.

## Limitaciones reales

- No hay autenticación, autorización por usuario ni moderación.
- No existe `DELETE /api/v1/reports/{id}`: un reporte borrado solo en el
  dispositivo reaparece en la siguiente sincronización, porque el servidor lo
  conserva y la app lo vuelve a descargar.
- SQLite es una persistencia local de MVP, no una base distribuida.
- No hay despliegue público ni TLS configurado por este proyecto.
- El rate limiting es básico y no sustituye controles de infraestructura.
- OSM se usa con atribución ODbL; sus teselas no se almacenan offline.
- Las capas derivadas de GeoMedellín/DANE y los snapshots geoespaciales se
  mantienen fuera de la publicación Git cuando la licencia o redistribución no
  está suficientemente justificada.
- No hay fotografías sincronizadas.
- IA contextual (F8): implementada en `app/ai_routes.py` y `app/ai_service.py`,
  **no activada** sin credenciales reales. Sin configuración responde `unavailable`
  (HTTP 503) sin simulación. Ver `../docs/FASE_8_IA_CONTEXTUAL.md`.
