# BAQUIANO — Auditoría Técnica Integral (F1–F9)

**Proyecto:** BAQUIANO — PWA cartográfica comunitaria  
**Ámbito:** Fases F1 a F9 (todo el ciclo de desarrollo)  
**Rama auditada (histórica):** `chore/f9-production-readiness` (HEAD `de6c358`, en el momento de la auditoría).
**Base (histórica):** `main` (`b814840`, sin modificar en el momento de la auditoría). La rama `main` actual incluye la fusión de `chore/f9-production-readiness` y el commit documental posterior (`ed08337`).
**Fecha:** 2026-12-26  
**Metodología:** revisión de código fuente, pruebas automatizadas, validación en navegador real, inspección de dependencias y documentación.

---

## 1. Resumen de auditoría

| Dimensión | Estado | Hallazgo principal |
|-----------|--------|--------------------|
| Funcionalidad implementada | VERDE | Todas las fases F1–F8 implementadas y verificadas; F9 (producción/readiness) cerrada |
| Pruebas automatizadas | VERDE | 75 backend + 63 frontend pasando, sin regresiones |
| Build y tipos | VERDE | `tsc --noEmit && vite build` limpio |
| Calidad de código | AMARILLO | Advertencia de chunk >500 kB en build (no bloqueante); CRLF de Windows en git diff (advertencia) |
| Seguridad (F5.3/F5.4) | VERDE | Auth real (PBKDF2-HMAC-SHA256, HMAC token, rate limiting, `owner_id`, tombstones) implementada y probada |
| Privacidad (F3G-2, F8) | VERDE | Fotos solo en dispositivo, EXIF eliminado, contexto IA minimizado, consentimiento por consulta |
| IA (F8) | AMARILLO | Implementada pero no activada (sin proveedor real, responde `unavailable`) |
| Documentación | VERDE | 5 docs cubren arquitectura, seguridad, F8, informe ejecutivo, auditoría |
| Despliegue/producción | ROJO | No activado por defecto; requiere HTTPS/TLS, secreto de auth, primer usuario, backups |

**Veredicto general:** Código fusionado en `main` y publicado en `origin`. No apto para producción real sin activación de auth, TLS y decisiones de despliegue.

---

## 2. Matriz de funcionalidades por fase

| Fase | Área | Implementado | Verificado | Notas |
|------|------|-------------|------------|-------|
| F1 | Mapa territorial (Leaflet + OSM) | ✅ | ✅ | Caminos rurales, equipamientos, límites administrativos |
| F2 | Persistencia local IndexedDB | ✅ | ✅ | v3: `community_reports`, `report_media`, `deleted_reports` |
| F3 | Reportes comunitarios | ✅ | ✅ | Crear, leer, eliminar, fotos locales opcionales |
| F3G-2 | Validación de fotografías | ✅ | ✅ | JPEG/PNG/WebP ≤10 MB, re-encodo, EXIF eliminado |
| F4 | Análisis territorial descriptivo | ✅ | ✅ | Conteo OSM, clasificación educativa, separación municipal |
| F5.2 | Diseño identidad/autorización | ✅ | Documentado | Matriz endpoint/rol/permiso, clasificación de datos |
| F5.3 | Autenticación real | ✅ | 31 pruebas | PBKDF2-HMAC-SHA256, HMAC token, rate limiting |
| F5.4 | Autorización y tombstones | ✅ | Incluidas en 31 | `owner_id`, roles, 401/403, DELETE tombstone idempotente |
| F6 | Sincronización offline/online | ✅ | E2E 15/15 | Subida/descarga idempotente, UUID estable, no duplicados |
| F7 | Evaluación de fuentes | ✅ | Documentado | Catálogo oficial, sin ingestión sin licencia, sin predicción |
| F8 | Asistente territorial IA | ✅ / No activado | Local OK | Allowlist, consentimiento por consulta, `unavailable` sin proveedor |
| F9 | Producción/readiness | ✅ | 48/48 navegador | Tests, build, documentación, merge a `main` |

---

## 3. Arquitectura técnica

### 3.1 Frontend

```
Capa        Tecnología                                 Responsabilidad
----------- ------------------------------------------ --------------------------------------------
UI          React + TypeScript + Vite                  MapView, ReportForm, ReportList, LoginForm, AiAssistantPanel
Estado      React hooks (useState, useCallback, useRef) Estado de reportes, auth, sync, visibilidad de capas
Persistencia IndexedDB v3 (Dexie-like nativo)          `community_reports`, `report_media`, `deleted_reports`
PWA         vite-plugin-pwa + Workbox                  Service Worker, precache, shell offline
Sincronización fetch + Authorization: Bearer           communitySync, reportSync, reportStore
i18n        ES/EN diccionarios src/i18n/               Claves auth, sync, UI, ayuda
Estilos     CSS (src/styles/app.css)                   Layout, mapa, tema claro/oscuro
```

### 3.2 Backend

```
Capa        Tecnología                                 Responsabilidad
----------- ------------------------------------------ --------------------------------------------
API         FastAPI                                    Endpoints reportes, auth, IA
Auth        auth.py (stdlib only)                      PBKDF2 hash, HMAC token, rate limiting, validación
Repo        repository.py                              SQLite, users, owner_id, deleted_reports, tombstones
IA          ai_routes.py + ai_service.py               Allowlist, consentimiento, sin proveedor real
Middleware  CORS + rate limit + request size           Orígenes explícitos, 429, límite 16 KB
```

### 3.3 Almacenamiento

| Almacén | Ubicación | Contenido | Sincroniza al backend |
|---------|-----------|-----------|----------------------|
| SQLite | `BAQUIANO_DB_PATH` (default `data/baquiano.db`) | `community_reports`, `users`, `deleted_reports` | Origen de verdad para reportes sincronizados |
| IndexedDB | Navegador del usuario | `community_reports`, `report_media`, `deleted_reports` | No (fotos nunca viajan al backend) |
| Cache Storage | Service Worker | Shell PWA, datos territoriales permitidos | No |
| localStorage | Navegador del usuario | `baquiano_auth_token`, `baquiano:deviceId`, preferencias | No |

---

## 4. Revisión de seguridad (F5.3/F5.4)

### 4.1 Autenticación

| Control | Implementación | Evidencia |
|---------|---------------|-----------|
| Hash de contraseña | PBKDF2-HMAC-SHA256, 100k iters, sal 16 bytes | `backend/app/auth.py:91-95` |
| Comparación constante | `hmac.compare_digest` | `backend/app/auth.py:109,162` |
| Token de acceso | HMAC-SHA256 firmado, base64url, TTL 900s | `backend/app/auth.py:133-142` |
| Verificación de token | Firma + expiración + formato | `backend/app/auth.py:145-168` |
| Rate limiting login | 5 fallos / 300s, 429 + Retry-After | `backend/app/auth.py:178-194`, `main.py:345-350` |
| Validación de secreto | ≥16 chars, rechaza valores por defecto | `backend/app/auth.py:59-88` |
| Validación de contraseña | ≥8, mayúscula, minúscula, dígito | `backend/app/auth.py:112-123` |
| Middleware auth | `get_current_user` / `require_auth` | `backend/app/main.py:175-219` |
| Startup validation | `RuntimeError` si auth=true sin secreto válido | `backend/app/main.py:236-241` |

### 4.2 Autorización

| Control | Implementación | Evidencia |
|---------|---------------|-----------|
| `owner_id` en reportes | Asignado desde token, nunca del cliente | `main.py:379`, `repository.py:85` |
| Lectura propia | `report.owner_id == current_user.id` | `main.py:415-416` |
| Rol global | `community_moderator`, `admin` leen/borrran todo | `main.py:227-231` |
| Reporte sin owner | 403 para usuarios comunes | `main.py:409-414` |
| DELETE con tombstone | Borrado lógico, idempotente, versionado | `main.py:420-456`, `repository.py:313-335` |
| Listado filtrado | Por `owner_id` salvo rol global | `main.py:498-506` |
| Endpoint deleted | Lista tombstones para sync | `main.py:466-485` |

### 4.3 Endpoints públicos (siempre sin auth)

- `GET /api/v1/health` — estado del servicio
- `GET /api/ai/status` — disponibilidad de IA (sin datos de reportes)

### 4.4 Modo prototipo vs protegido

| Variable | Default | Efecto |
|----------|---------|--------|
| `BAQUIANO_AUTH_ENABLED` | `false` | Endpoints de reportes abiertos (prototipo) |
| `BAQUIANO_AUTH_ENABLED=true` | — | Requiere `BAQUIANO_AUTH_SECRET`, auth en reportes |

### 4.5 Riesgos de seguridad documentados

| Riesgo | Gravedad | Mitigación |
|--------|----------|------------|
| Rate limiting en memoria (no WAF) | Media | Proxy/WAF de infraestructura |
| JWT secreto por env var | Media | Gestión de secretos, rotación |
| No hay refresh token ni revocación JTI | Media | Decisión de arquitectura pendiente |
| HTTPS/TLS no configurado en código | Alta | Terminar TLS en proxy/WAF |
| Fotos no viajan al backend | VERDE | Arquitectura deliberada; si se añade, requiere almacenamiento privado |

---

## 5. Revisión de privacidad (F3G-2, F8)

| Área | Práctica | Evidencia |
|------|----------|-----------|
| Fotografías | Solo en IndexedDB, una por reporte, no viajan al backend | `src/lib/reportMedia.ts`, `README.md` |
| EXIF | Eliminado mediante canvas re-encodo | `src/lib/reportMedia.ts` |
| Límites foto | ≤10 MB entrada, ≤1600 px, ≤300 KB almacenado | `src/lib/reportMedia.ts` |
| Contexto IA | 11 indicadores permitidos, `community_reports_local_count` excluido | `src/lib/aiContext.ts` |
| Consentimiento IA | Por consulta, granular, desactivado por defecto | `src/components/AiAssistantPanel.tsx` |
| Datos mínimos IA | Tipo + fecha + contexto animal opcional, máx. 5 reportes | `FASE_8_IA_CONTEXTUAL.md` |
| No secretos en repo | Credenciales son env vars, no se registran | `backend/app/auth.py`, `README.md` |

---

## 6. Revisión de pruebas

### 6.1 Backend (75 pruebas)

| Archivo | Pruebas | Área |
|---------|---------|------|
| `backend/tests/test_auth.py` | 31 | Auth: hash/verify, tokens, configuración, secreto, rate limiting, delete propio/ajeno, idempotencia, 409, ownerless 403, moderador ownerless |
| `backend/tests/test_api.py` | 8 | API de reportes en aislamiento |
| Otras existentes | 36 | F6 sync, F3G-2, cartografía, IA, etc. |

Resultado: **75/75 pasando**.

### 6.2 Frontend (63 pruebas)

| Archivo | Pruebas | Área |
|---------|---------|------|
| `tests/cartography.test.mjs` | — | Estilos de polígonos, hidrografía, malla vial, coherencia cromática |
| `tests/markerCluster.test.mjs` | — | Agrupación determinista por zoom |
| `tests/F3G-2-photo-validation.test.mjs` | — | Validación JPEG/PNG/WebP, límites, IndexedDB v3 |
| `tests/communityReport.test.mjs` | — | Categorías, contexto animal, coordenadas, descripción, IDs, fechas, valores reservados |
| `tests/reportStoreDelete.test.mjs` | — | Duplicados, doble envío, recuperación, eliminación, rollback |
| `tests/networkStats.test.mjs` | — | Haversine, agregación, separación de fuentes |
| `tests/aiContext.test.mjs` | — | Contexto bilingüe, ámbitos, fuentes, limitaciones |
| `tests/F6-*.test.mjs` | — | Offline/online, fallos servidor, reintentos, recuperación, contrato envío, paridad ES/EN |
| `tests/uxTerminology.test.mjs` | — | Paridad ES/EN, guía, glosario, etiquetas comunitarias |

Resultado: **63/63 pasando**.

### 6.3 Validación en navegador real (F9)

- Sonda `_f9_browser_probe.mjs`: **48/48 OK** en Chrome 159 headless.
- Sonda E2E F6 contra uvicorn real: **15/15 OK**.

---

## 7. Calidad de código

### 7.1 TypeScript

- `tsc --noEmit`: sin errores.
- `vite build`: exitoso, 47 módulos transformados.
- Advertencia: chunk `index-zMnyUZEW.js` de 576 kB > 500 kB (no bloqueante, considera code-splitting en futuro).

### 7.2 Python

- `pytest backend/tests -q`: 75 pasando, 1 advertencia (StarletteDeprecationWarning por `httpx` en testclient, no bloqueante).
- Solo dependencias de stdlib para crypto (no requiere `bcrypt`/`argon2` externos).

### 7.3 Git

- `git diff --check`: sin errores de whitespace (solo advertencias CRLF de Windows, preexistentes).
- Working tree limpio, rama sincronizada con `origin`.

---

## 8. Documentación

| Documento | Contenido | Estado |
|-----------|-----------|--------|
| `README.md` | Ejecución, arquitectura, fuentes, F8, F5.3/F5.4, limitaciones | Actualizado |
| `README.en.md` | Versión en inglés de README | Existente |
| `docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md` | Diagnóstico, diseño, matriz endpoint/rol, diagramas Mermaid, estado F5.3/F5.4 | Actualizado (sección 18) |
| `docs/BLUEPRINT_TECNICO_F9.md` | Blueprint técnico integral, arquitectura, flujos, despliegue | Actualizado |
| `docs/FASE_8_IA_CONTEXTUAL.md` | Arquitectura, flujo, contexto, consentimiento, seguridad, endpoints, env vars | Actualizado |
| `docs/INFORME_EJECUTIVO_BAQUIANO.md` | Informe ejecutivo de fase F9 | Nuevo |
| `docs/AUDITORIA_TECNICA_INTEGRAL_BAQUIANO.md` | Esta auditoría | Nuevo |

---

## 9. Dependencias y entornos

### 9.1 Frontend

| Dependencia | Propósito | Versión |
|-------------|-----------|---------|
| React | Interfaz de usuario | ^19 |
| TypeScript | Tipado estático | — |
| Vite | Build y dev server | ^8 |
| Leaflet | Mapa interactivo | — |
| vite-plugin-pwa | PWA / Workbox | — |

### 9.2 Backend

| Dependencia | Propósito | Versión |
|-------------|-----------|---------|
| FastAPI | API web | — |
| uvicorn | Servidor ASGI | — |
| pytest | Pruebas | — |
| Crypto | stdlib (`hashlib`, `hmac`, `base64`, `os`) | Python 3.15.2 |

### 9.3 Entorno verificado

- Node.js v26.13.0, npm 11.20.0
- Python 3.15.2
- Windows (PowerShell 5.1)
- Chrome 159 (validación en navegador real)

---

## 10. Decisiones pendientes para producción

| # | Decisión | Impacto |
|---|----------|---------|
| 1 | Activar `BAQUIANO_AUTH_ENABLED=true` | Requiere secreto y HTTPS |
| 2 | Provisionar primer usuario admin | `backend/scripts/create_first_user.py` |
| 3 | Configurar proxy/WAF para TLS | Terminación HTTPS obligatoria |
| 4 | Automatizar backups de SQLite | Política de retención de tombstones |
| 5 | Activar proveedor IA real (F8) | Credencial autorizada + prueba real |
| 6 | Soporte de fotografías en backend | Almacenamiento privado por propietario |

---

## 11. Conclusión de la auditoría

BAQUIANO alcanza la fase F9 con todas las funcionalidades planeadas implementadas y verificadas. El código pasa todas las pruebas automatizadas (75 backend + 63 frontend), el build de frontend es limpio, y la validación en navegador real reporta 48/48 comprobaciones OK.

La autenticación y autorización (F5.3/F5.4) están implementadas con criptografía de stdlib (PBKDF2-HMAC-SHA256, HMAC-SHA256), rate limiting, autorización por propiedad y rol, y tombstones para borrado sincronizado. El modo protegido no está activado por defecto (`BAQUIANO_AUTH_ENABLED=false`) y requiere configuración de despliegue para activarse.

**Recomendación:** No declarar producción hasta completar las decisiones de despliegue enumeradas en la sección 10.
