# BAQUIANO — Informe Ejecutivo (Fase F9)

**Proyecto:** BAQUIANO — PWA cartográfica comunitaria para Medellín / San Antonio de Prado  
**Estado:** Prototipo estudiantil (Cosmo Hacks 2026) — Fase F9 (producción/readiness) cerrada  
**Rama:** `chore/f9-production-readiness` → `main` (fast-forward)  
**Fecha:** 2026-12-26  
**Autor:** Equipo de desarrollo BAQUIANO

---

## 1. Resumen ejecutivo

BAQUIANO es una aplicación web progresiva (PWA) bilingüe (ES/EN) para mapeo comunitario offline-first. Permite a residentes documentar caminos rurales, obstáculos georreferenciados y condiciones de infraestructura territorial, con persistencia local en IndexedDB, sincronización opcional con un backend FastAPI/SQLite, y un asistente territorial de IA (F8) implementado pero no activado con proveedor real.

La fase F9 cierra la preparación para producción con:

- **Autenticación y autorización reales** (F5.3/F5.4): PBKDF2-HMAC-SHA256 para contraseñas, tokens HMAC-SHA256 con comparación constante, rate limiting de login, autorización por propiedad (`owner_id`) o rol global (`community_moderator`/`admin`), tombstones para borrado lógico sincronizado.
- **Pruebas integrales:** 75 pruebas backend + 63 pruebas frontend pasando, sin regresiones.
- **Validación en navegador real:** 48/48 comprobaciones OK en Chrome headless (F9 browser probe).
- **Documentación completa:** seguridad/identidad/autorización, blueprint técnico F9, fase 8 IA contextual, informe ejecutivo y auditoría técnica integral.

**Veredicto:** El código se ha fusionado en `main` (fast-forward) y se ha publicado en `origin`. La aplicación no está activada en modo protegido por defecto (`BAQUIANO_AUTH_ENABLED=false`); activarla requiere `BAQUIANO_AUTH_SECRET`, HTTPS/TLS por infraestructura, y provisión del primer usuario mediante `backend/scripts/create_first_user.py`.

---

## 2. Alcance y funcionalidades implementadas

| Fase | Área | Estado | Detalle |
|------|------|--------|---------|
| F3G-2 | Validación y gestión de fotografías | ✅ Implementado | JPEG/PNG/WebP ≤10 MB, re-encodo JPEG ≤1600 px/≤300 KB, EXIF eliminado, fotos solo en dispositivo |
| F4 | Análisis territorial descriptivo | ✅ Implementado | Conteo y longitud de red OSM, clasificación educativa, separaciones municipales |
| F5.2 | Diseño de identidad/autorización | ✅ Documentado | Matriz endpoint/rol/permiso, clasificación de datos, diagramas Mermaid |
| F5.3 | Autenticación real | ✅ Implementado | Login PBKDF2 + HMAC token, rate limiting, validación de secreto y fortaleza de contraseña |
| F5.4 | Autorización y tombstones | ✅ Implementado | `owner_id`, roles, 401/403, DELETE con tombstone idempotente, listado filtrado por propietario |
| F6 | Sincronización offline/online | ✅ Implementado | Subida/descarga idempotente, UUID estable, no duplicados, `PENDING_LOCAL`→`SYNCED` |
| F7 | Evaluación de fuentes territoriales | ✅ Documentado | Catálogo de fuentes oficiales, sin ingestión sin licencia, sin predicción de riesgo |
| F8 | Asistente territorial IA | ✅ Implementado / No activado | Contexto allowlist, consentimiento por consulta, sin simulación, `unavailable` sin proveedor |
| F9 | Producción/readiness | ✅ Cerrado | Tests, build, navegador real, documentación, merge a `main`, publicación en `origin` |

---

## 3. Resultados de verificación

### 3.1 Pruebas automatizadas

| Batería | Archivo | Resultado |
|---------|---------|-----------|
| Backend | `backend/tests/test_auth.py` + existentes | **75/75 pasando** |
| Frontend | `tests/` (7 archivos) | **63/63 pasando** |
| Build frontend | `tsc --noEmit && vite build` | **Pasó** (sin errores de TypeScript) |
| Whitespace | `git diff --check` | **Sin errores** |

### 3.2 Validación en navegador real (F9)

- Sonda `_f9_browser_probe.mjs` contra `vite preview` + backend uvicorn con SQLite temporal: **48/48 comprobaciones OK**.
- Cubre: arranque, mapa con controles/escala/norte, leyenda y capas, formulario y validación, alta con fotografía, persistencia tras recargar, eliminación conjunta de reporte y fotografía, estado vacío, service worker activo, precache, recarga offline, datos cacheados sin conexión, alta offline, persistencia en IndexedDB, reconexión con sincronización, ausencia de duplicados, asistente de IA en estado no disponible, vista móvil 390×844.

### 3.3 Sonda E2E F6

- Contra uvicorn real con SQLite temporal: **15/15 comprobaciones** (alta 201, reintento idempotente 200, rechazo 422 de campos locales, CORS de `vite preview`).

---

## 4. Autenticación y autorización (F5.3/F5.4)

### 4.1 Mecanismo

| Elemento | Implementación |
|----------|----------------|
| Hash de contraseña | PBKDF2-HMAC-SHA256, 100 000 iteraciones, sal criptográfica aleatoria (16 bytes) |
| Token de acceso | HMAC-SHA256 firmado, comparación constante, TTL 900 s (configurable) |
| Rate limiting login | 5 fallos en 300 s → 429 con `Retry-After: 300` |
| Validación de secreto | Mínimo 16 caracteres, rechaza valores por defecto inseguros |
| Validación de contraseña | ≥8 caracteres, mayúscula, minúscula, dígito |
| Sesión | Token en `localStorage` (frontend), cabecera `Authorization: Bearer <token>` |
| Cierre de sesión | `clearToken()` descarta token y vuelve a pantalla de login |

### 4.2 Endpoints protegidos

| Endpoint | Método | Acceso (modo protegido) |
|----------|--------|-------------------------|
| `POST /auth/login` | POST | Público (emite token, 429 tras 5 fallos) |
| `POST /api/v1/reports` | POST | Autenticado; asigna `owner_id` desde token; 409 si tombstone vigente |
| `GET /api/v1/reports/{id}` | GET | Autenticado; 401 sin sesión, 403 si ajeno y sin rol global |
| `GET /api/v1/reports` | GET | Autenticado; filtra por `owner_id` salvo rol global |
| `DELETE /api/v1/reports/{id}` | DELETE | Autenticado; tombstone idempotente; 403 si ajeno |
| `GET /api/v1/reports/deleted` | GET | Autenticado; lista tombstones del servidor |

### 4.3 Roles

| Rol | Descripción |
|-----|-------------|
| `usuario` | Crea y gestiona sus propios reportes (`owner_id`) |
| `community_moderator` | Listado global, borrado de reportes ajenos, moderación |
| `admin` | Gestión de usuarios, configuración, auditoría |

### 4.4 Modo prototipo vs modo protegido

`BAQUIANO_AUTH_ENABLED=false` (por defecto): comportamiento idéntico al prototipo actual, sin autenticación.  
`BAQUIANO_AUTH_ENABLED=true`: requiere `BAQUIANO_AUTH_SECRET`, auth en endpoints de reportes, 401/403 aplicados.

---

## 5. Protección de datos y privacidad

- **Fotografías:** almacenadas solo en IndexedDB del dispositivo, nunca viajan al backend, EXIF eliminado.
- **Contexto IA:** minimizado (11 indicadores permitidos, `community_reports_local_count` excluido), consentimiento granular por consulta.
- **No hay secretos en el repositorio:** claves y credenciales son variables de entorno, no se registran en logs.
- **CORS:** orígenes explícitos, rechazo de wildcard `*` y valores vacíos.
- **Rate limiting:** en memoria para login y endpoints (no sustituye WAF de infraestructura).

---

## 6. Limitaciones y dependencias externas

| Elemento | Estado | Requerimiento para activar |
|----------|--------|---------------------------|
| Modo protegido (`BAQUIANO_AUTH_ENABLED=true`) | No activado por defecto | `BAQUIANO_AUTH_SECRET` (≥16 chars, no por defecto) |
| Primer usuario admin | No provisionado | `backend/scripts/create_first_user.py` (interactivo, `getpass`) |
| HTTPS/TLS | No configurado en código | Proxy/WAF de infraestructura |
| Proveedor IA real (F8) | No activado | `BAQUIANO_AI_API_KEY`, `BAQUIANO_AI_PROVIDER`, `BAQUIANO_AI_BASE_URL` (HTTPS) |
| Backups de SQLite | No automatizados | Política de retención y copias de seguridad |
| Fotografías en backend | No soportado | Almacenamiento privado por propietario, URL firmada |

---

## 7. Conclusión y recomendaciones

BAQUIANO alcanza la fase F9 con todas las funcionalidades planeadas implementadas y verificadas. El código se ha fusionado en `main` (fast-forward) y se ha publicado en `origin`.

**Recomendaciones para despliegue real:**

1. Activar `BAQUIANO_AUTH_ENABLED=true` solo con `BAQUIANO_AUTH_SECRET` seguro y HTTPS/TLS.
2. Provisionar el primer usuario admin mediante `backend/scripts/create_first_user.py`.
3. Configurar proxy/WAF para terminación TLS y rate limiting de infraestructura.
4. Automatizar backups de SQLite y definir política de retención de tombstones.
5. No activar proveedor IA real sin credencial autorizada y prueba real.

---

## 8. Evidencia

- `backend/app/auth.py` — autenticación, tokens, rate limiting.
- `backend/app/main.py` — endpoints protegidos, login, DELETE/tombstone, listado filtrado.
- `backend/app/repository.py` — tabla `users`, `owner_id`, `deleted_reports`, CRUD auth.
- `backend/scripts/create_first_user.py` — creación del primer usuario admin.
- `backend/tests/test_auth.py` — 31 pruebas de auth (F5.3/F5.4).
- `src/lib/auth.ts` — token en `localStorage`, `login()`.
- `src/components/LoginForm.tsx` — pantalla de login.
- `src/App.tsx` — estado de autenticación, pantalla de login, botón logout.
- `src/lib/communitySync.ts` — header `Authorization`, sincronización de tombstones.
- `src/lib/reportStore.ts` — IndexedDB v3 con tienda `deleted_reports`.
- `src/lib/reportSync.ts` — tipos y funciones de tombstones remotos.
- `docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md` — diseño y estado de implementación.
- `docs/BLUEPRINT_TECNICO_F9.md` — blueprint técnico integral.
- `docs/FASE_8_IA_CONTEXTUAL.md` — documentación de F8.
- `docs/AUDITORIA_TECNICA_INTEGRAL_BAQUIANO.md` — auditoría técnica integral (este conjunto).
