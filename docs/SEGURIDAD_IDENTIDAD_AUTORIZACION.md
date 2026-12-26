# BAQUIANO — F5.2: Diseño de Identidad, Autorización y Protección de Datos

> **ADVERTENCIA DE CONSISTENCIA DOCUMENTAL:** Las secciones 1 a 17 describen el estado de BAQUIANO **antes de la implementación de F5.3/F5.4** (diagnóstico de la fase F5.2, registro histórico). No reflejan el estado actual del repositorio tras la fusión de `chore/f9-production-readiness` en `main`. La implementación real de autenticación, autorización y tombstones está documentada en la **sección 18** ("Estado de implementación (F5.3 / F5.4)"). No interpretar las secciones históricas como estado vigente.

**Estado:** documento de diagnóstico y diseño (fase F5.2, registro histórico). La implementación posterior de F5.3/F5.4 está en la sección 18.

**Ámbito (histórico, pre-F5.3/F5.4):** rama `chore/f9-production-readiness`, commit base `845a5da` (main `b814840` sin cambios en ese momento). Este documento (`docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md`) fue creado antes de la fusión F9 y permanece como registro del diagnóstico previo.

---

## 1. Resumen ejecutivo

BAQUIANO es una aplicación comunitaria de mapeo offline-first (PWA con React/Vite frontend y FastAPI/SQLite backend). Al cierre de la fase F5.2 no existe modelo de usuario, roles, sesiones ni autenticación: todos los endpoints de reportes están abiertos a cualquier cliente que alcance el host/puerto. Las fotografías permanecen solo en IndexedDB del dispositivo; no viajan al backend. No hay endpoint `DELETE` remoto; el borrado es exclusivamente local.

Este documento diagnostica la arquitectura actual, propone un diseño de identidad/autorización/protección de datos (sin implementarlo), define una matriz endpoint/rol/permiso, dos diagramas Mermaid (identidad/autorización y sincronización/eliminación), un plan de pruebas con fixtures sintéticos, riesgos, archivos a modificar y un plan por etapas. La matriz de estado concluye que BAQUIANO **no está listo para producción** (ROJO) ni para staging sin cambios (AMARILLO); las pruebas locales están VERDE.

---

## 2. Estado actual comprobado

### 2.1 Rama y repositorio
- Rama actual: `chore/f9-production-readiness` (HEAD `845a5da`, tracking `origin/chore/f9-production-readiness`).
- `main`: `b814840`, sin modificar.
- `feat/f8-contextual-ai-progress`: `07f410a`, pusheada a `origin`; no hay PR asociada en GitHub (API devolvió `[]`).

### 2.2 Cambios locales sin commitear
- `backend/app/main.py`: endurecimiento CORS (`_parse_cors_origins()` rechaza `*` y valores vacíos; orígenes explícitos por variable de entorno).
- `backend/tests/test_f9_hardening.py`: 2 pruebas CORS nuevas, sin rastrear.
- `docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md`: este documento, sin rastrear.

### 2.3 Verificaciones recientes
- `pytest backend/tests -q`: 45 pass.
- `node --test tests`: 63 pass.
- `npm run build`: pass.
- `git diff --check`: solo advertencia CRLF en `main.py` (no error).
- Smoke: `GET /api/v1/health` OK; `GET /api/ai/status` devuelve `unavailable` (sin proveedor real de IA).

### 2.4 Modelo de usuario
**No existe.** `backend/app/repository.py` solo persiste `community_reports` en SQLite. `src/domain/communityReport.ts` modela reportes comunitarios, no personas ni cuentas. No hay tabla de usuarios, roles, credenciales, sesiones, tokens ni proveedor de identidad.

### 2.5 Roles y permisos
**No existen.** Toda operación expuesta por la API es accesible por cualquier cliente que pueda alcanzar el host/puerto.

### 2.6 Sesión o mecanismo de identidad
**No existe.** No hay sesión, cookie, JWT, clave API ni cabecera de autorización. `app.state.repository` es compartido por todas las solicitudes sin distinción de quién las hace.

### 2.7 Endpoints comprobados
| Endpoint | Método | Descripción | Protección actual |
|---|---|---|---|
| `GET /api/v1/health` | GET | Estado del servicio | Público, sin auth |
| `POST /api/v1/reports` | POST | Crea/reemplaza idempotente un reporte comunitario | Público, sin auth |
| `GET /api/v1/reports/{id}` | GET | Lee un reporte por UUID | Público, sin auth |
| `GET /api/v1/reports` | GET | Lista reportes paginados con filtros | Público, sin auth |
| `GET /api/ai/status` | GET | Disponibilidad del asistente IA | Público, sin auth |
| `POST /api/ai/ask` | POST | Consulta al asistente IA (sin proveedor real) | Público, sin auth |

No existe ningún endpoint `DELETE /api/v1/reports/{id}` ni de actualización parcial. El borrado solo ocurre localmente en IndexedDB (`deleteReport` en `src/lib/reportStore.ts`).

### 2.8 Información comunitaria expuesta sin autenticación
Todo lo que el backend almacena y sirve está expuesto a cualquier llamante:
- Identificador UUID del reporte
- Tipo de reporte (categoría)
- Descripción libre (máx. 500 caracteres)
- Coordenadas precisas (latitud/longitud)
- Fecha de creación (ISO UTC)
- Contexto animal opcional (`animalContext`, `animalKind`)
- Estado de sincronización local (`SYNCED`/`PENDING_LOCAL`)
- Marca de recepción del servidor (`server_received_at`)
- Hash del payload

Las fotografías locales permanecen solo en IndexedDB del dispositivo; no viajan al backend. Los datos comunitarios (reportes) no se anonimizan ni se separan por propietario en el servidor.

### 2.9 Sincronización actual
- `src/lib/communitySync.ts`: sincronización frontend → backend, sin envío de credenciales.
- `src/lib/reportSync.ts`: núcleo puro de sync; merge remoto no sobrescribe local.
- `src/lib/reportStore.ts`: IndexedDB v2 con `community_reports` y `report_media`; `deleteReport` solo local.

### 2.10 Qué ocurre al eliminar un reporte local
`deleteReport` borra el reporte y sus medios de IndexedDB del dispositivo. Si el mismo reporte existe en el servidor (previa sincronización), no se notifica al servidor ni se escribe tombstone. Al siguiente ciclo de sincronización, el reporte puede reaparecer en el dispositivo si el servidor lo devuelve. No hay mecanismo de borrado remoto sincronizado.

### 2.11 Garantías que existen y no existen
**Existen:** CORS endurecido (rechazo de wildcard), rate limiting en memoria, IA sin proveedor real (no registra claves ni datos sensibles), fotos solo en dispositivo, consentimiento granular por consulta en F8, pruebas locales pasando.
**No existen:** autenticación, autorización, sesiones, JWT, modelo de usuario, roles, permisos, endpoint DELETE remoto, tombstones, HTTPS/TLS obligatorio, backups validados, WAF, gestión de secretos, rotación/revocación de sesiones.

---

## 3. Arquitectura existente

### Backend (FastAPI / Python / SQLite)
- `backend/app/main.py`: aplicación FastAPI, CORS endurecido, `app.state.repository` compartido, rutas de reportes y IA sin auth.
- `backend/app/repository.py`: repositorio SQLite `community_reports` sin columna de propietario ni soft-delete/tombstone.
- `backend/app/ai_routes.py`: endpoints IA abiertos, allowlist de indicadores, consentimiento comunitario opcional.
- `backend/app/ai_service.py`: servicio IA sin proveedor real, sin registro de claves ni datos sensibles.
- `backend/tests/conftest.py`: pytest configurado sin `PYTHONPATH`.
- `backend/tests/test_f9_hardening.py`: pruebas CORS nuevas (sin rastrear).

### Frontend (React / Vite / TypeScript / Leaflet / PWA)
- `src/lib/communitySync.ts`: sincronización frontend → backend, sin credenciales.
- `src/lib/reportStore.ts`: IndexedDB v2 (`community_reports` + `report_media`); `deleteReport` solo local.
- `src/lib/reportSync.ts`: núcleo puro de sync; merge remoto no sobrescribe local.
- `src/domain/communityReport.ts`: modelo local de reportes (UUID, campos, sin owner).
- `src/components/AiAssistantPanel.tsx`: panel asistente IA con consentimiento granular por consulta.

### Almacenamiento
- SQLite backend: tabla `community_reports` (UUID, categoría, descripción, coordenadas, fechas, hash). Sin `owner_id`, sin `deleted_at`, sin tombstones.
- IndexedDB local: `community_reports` y `report_media`; fotografías solo locales.

---

## 4. Problemas y límites identificados

| Problema | Naturaleza | Evidencia |
|---|---|---|
| Ausencia de autenticación expone reportes, coordenadas y descripciones | Seguridad crítica | Endpoints de reportes abiertos (sección 2.7) |
| No existe endpoint DELETE remoto; borrado local reaparece al sincronizar | Consistencia de datos | `deleteReport` solo en IndexedDB; no hay `DELETE` ni tombstones |
| Reportes sin propietario atribuible | Gobernanza | `community_reports` sin columna `owner_id`; `communityReport.ts` sin owner |
| Rate limiting en memoria no es WAF | Infraestructura | Implementado en proceso; se reinicia al reiniciar |
| Fotografías no viajan al backend hoy, pero si se añade subida necesita almacenamiento privado | Protección de datos | `report_media` solo en IndexedDB |
| JWT / secretos / rotación / revocación pendientes | Gestión de sesiones | No hay mecanismo de identidad |
| No hay backups ni política de retención | Operacional | Ruta SQLite configurable por env var; sin automatización |
| Sincronización no distingue propietario entre dispositivos | Privacidad | `syncStatus` es estado de dispositivo, no de usuario |

### Incertidumbres
- No se sabe si el despliegue futuro permitirá registro de usuarios (`POST /auth/register`) o solo creación fuera de banda.
- No se sabe si se requerirá pertenencia grupal (`Community`/`Organization`) o solo propiedad individual.
- No se sabe qué canal se usará para restablecimiento de contraseña (email/SMS/ninguno).
- No se ha decidido si los reportes históricos anónimos (`owner_id = NULL`) son legibles solo por moderación o se migran a un usuario legacy.

---

## 5. Clasificación de datos

| Categoría | Ejemplos en BAQUIANO | Acceso | Protección propuesta |
|---|---|---|---|
| **Públicos** | Indicadores territoriales (OSM, GeoMedellín, DANE derivados), disponibilidad de IA (`/api/ai/status`), salud del servicio (`/api/v1/health`) | Cualquier cliente, sin auth | Sin auth; atribución y limitaciones documentadas (F7) |
| **Comunitarios compartidos** | Reportes comunitarios (categoría, descripción, coordenadas, fecha) | Propietario del reporte; roles de moderación con permiso explícito | Auth + validación de propiedad (`owner_id`); listado filtra por propietario salvo rol global |
| **Privados** | Credenciales de usuario, JWT, refresh tokens, hash de contraseña, datos de sesión | Solo el usuario propietario y el backend | Almacenamiento cifrado en reposo (hash bcrypt/argon2), JWT firmado, TLS en tránsito |
| **Sensibles o restringidos** | Fotografías y metadatos EXIF, coordenadas precisas asociadas a identidad, consentimiento de IA por consulta | Propietario; ningún acceso análogo | Fotos solo en dispositivo (IndexedDB); si se suben, almacenamiento privado por propietario, sin EXIF, URL firmada de corta duración; consentimiento de IA registrado por usuario y consulta |

### Justificación de la clasificación
No se asume que todos los reportes comunitarios deban ser privados ni que todos deban ser públicos. Un reporte comunitario puede contener información sensible (coordenadas precisas, descripción de fauna, contexto de avistamiento) que pertenece a quien lo creó, por lo que se clasifica como "comunitario compartido" con acceso restringido a propietario y roles autorizados. Los indicadores territoriales son datos públicos de referencia y se mantienen sin auth. Las fotografías y metadatos se tratan como sensibles por contener posibles datos personales y geolocalización precisa; por tanto no viajan al backend en la arquitectura actual.

---

## 6. Diseño de identidad y autenticación (propuesta original, fase F5.2)

Esta sección recoge el diseño originalmente propuesto antes de F5.3/F5.4. La solución finalmente implementada se documenta en la sección 18 y difiere en el algoritmo criptográfico: se usaron PBKDF2-HMAC-SHA256 para contraseñas y tokens firmados con HMAC-SHA256 (no JWT ni bcrypt/Argon2).

### 6.1 Identidad de usuario
- Modelo mínimo `User`: `id` (UUID), `email` o `username` único, `password_hash` (bcrypt/argon2, nunca texto plano), `role`, `created_at`, `is_active`.
- Columna `CommunityReport.owner_id` (nullable, para retrocompatibilidad con reportes históricos anónimos).
- Tabla opcional `Community`/`Organization` si se requiere pertenencia grupal (decisión pendiente: no se asume que un token compartido = comunidad).

### 6.2 Autenticación
- Endpoint `POST /auth/login` → emite JWT de acceso de corta vida + refresh token opcional.
- Verificación de contraseña con comparación de constante de tiempo.
- JWT firmado con clave secreta por variable de entorno (`BAQUIANO_AUTH_SECRET`), algoritmo HS256 o RS256, expiración configurable (`BAQUIANO_AUTH_ACCESS_TTL_SECONDS`, default 900 s).
- Middleware de autenticación que extrae `Authorization: Bearer <jwt>` y popula `request.state.user`.
- Registro de usuario (`POST /auth/register`) solo si el despliegado lo habilita; de lo contrario, usuarios creados fuera de banda (migración/CLI).
- **No se almacena contraseña en texto plano.** No se envía contraseña al frontend. No se expone `password_hash` en respuestas.

### 6.3 Gestión y expiración de sesiones
- JWT de acceso con TTL corto (ej. 15 min) y rotación opcional.
- Refresh token almacenado solo en backend (si se implementa), con expiración y rotación.
- Revocación: lista negra de JTI (identificador de JWT) en Redis/DB o versión de usuario incrementada en cambio de contraseña.
- Cierre de sesión: cliente descarta token; backend opcionalmente invalida JTI.

### 6.4 Recuperación y revocación de credenciales
- Restablecimiento de contraseña por token de un solo uso enviado por canal externo (email/SMS), decisión de infraestructura pendiente.
- Cambio de contraseña requiere autenticación previa y verificación de contraseña actual.
- Bloqueo temporal tras intentos fallidos de login (rate limit por IP/usuario).

### 6.5 Tratamiento de solicitudes anónimas
- Cuando `BAQUIANO_AUTH_ENABLED=false` (modo actual/prototipo), el comportamiento es idéntico al de hoy: endpoints públicos sin auth. Modo no apto para producción con datos sensibles.
- Cuando `BAQUIANO_AUTH_ENABLED=true`, las solicitudes anónimas a endpoints protegidos reciben `401 Unauthorized`.

### 6.6 Principio de no autenticación a medias
Si no hay proveedor de identidad ni decisiones de negocio (¿quién puede ver reportes de otro vecino?), no se agrega un "token compartido" ni login ficticio. La arquitectura es diseño para staging; los cambios de identidad se añaden como capa opcional detrás de `BAQUIANO_AUTH_ENABLED` desactivada por defecto.

---

## 7. Modelo de roles y permisos

| Rol | Descripción | Permisos representativos |
|---|---|---|
| `usuario` | Persona que crea y gestiona sus propios reportes | Crear reportes (asigna `owner_id`), leer/editar/borrar propios, consentir IA por consulta |
| `community_moderator` | Rol de moderación (decisión de negocio) | Listado global de reportes, borrado de reportes ajenos, moderación de contenido |
| `admin` | Administración del sistema | Gestión de usuarios, configuración, auditoría |

- Dependencia FastAPI `get_current_user` (requerida en endpoints protegidos) y `get_current_active_user` (filtra `is_active`).
- Autorización por propiedad: `report.owner_id == current_user.id` para modificar/borrar propio.
- Endpoints sin auth: `GET /api/v1/health` y, opcionalmente, `GET /api/ai/status` (solo disponibilidad, sin datos de reportes).

---

## 8. Matriz endpoint / rol / permiso

| Endpoint | Método | Datos involucrados | Acceso actual comprobado | Acceso propuesto | Rol o condición requerida | Riesgo principal |
|---|---|---|---|---|---|---|
| `GET /api/v1/health` | GET | Estado del servicio | Público, sin auth | Público, sin auth | Ninguno | Bajo (sin datos de usuarios) |
| `GET /api/ai/status` | GET | Disponibilidad de IA | Público, sin auth | Público, sin auth | Ninguno | Bajo (sin datos de reportes) |
| `POST /api/ai/ask` | POST | Contexto comunitario minimizado + consentimiento | Público, sin auth (sin proveedor real) | Autenticado + consentimiento explícito por consulta | Usuario autenticado | Exposición de contexto comunitario sin identidad vinculante |
| `POST /auth/login` | POST | Credenciales de usuario | Inexistente | Público (emite JWT) | Ninguno | Fuerza bruta si no hay rate limit |
| `POST /auth/register` | POST | Datos de registro | Inexistente | Opcional, solo si habilitado por despliegue | Ninguno o admin | Registro abierto sin control |
| `POST /api/v1/reports` | POST | Categoría, descripción, coordenadas, contexto animal | Público, sin auth | Autenticado; asigna `owner_id = current_user.id` | Usuario autenticado | Creación de reportes anónimos sin atribución |
| `GET /api/v1/reports/{id}` | GET | UUID, categoría, descripción, coordenadas, fechas | Público, sin auth | Autenticado; valida `owner_id == usuario` o rol | Usuario autenticado (propietario o moderación) | Lectura de reportes ajenos |
| `GET /api/v1/reports` | GET | Lista paginada de reportes con filtros | Público, sin auth | Autenticado; filtra por `owner_id` salvo rol global | Usuario autenticado (propios) o moderación (global) | Listado de reportes ajenos |
| `DELETE /api/v1/reports/{id}` | DELETE | UUID, tombstone | **No existe** | Autenticado; escribe tombstone, no borrado físico inmediato | Usuario autenticado (propietario) o moderación | Borrado de reportes ajenos |
| `POST /auth/logout` | POST | Token de sesión | **No existe** | Autenticado; invalida JTI | Usuario autenticado | Sesión persistente tras logout |

Leyenda: ✅ permitido, ❌ denegado (401/403), ⚠️ condicional, "No existe" = endpoint propuesto, no implementado.

---

## 9. Diagrama Mermaid de identidad y autorización

```mermaid
flowchart TB
  subgraph Cliente["Dispositivo / Navegador (PWA)"]
    UI[Interfaz BAQUIANO]
    IDB[(IndexedDB local\nreportes + fotos)]
    UI -->|guarda local| IDB
    UI -->|consentimiento IA por consulta| IAUI[Panel asistente IA]
  end

  subgraph Red["Red (TLS recomendado)"]
    GW[Proxy/WAF\nTLS + CORS explícito + rate-limit]
  end

  subgraph Backend["Backend FastAPI (localhost/staging)"]
    Pub[GET /api/v1/health\nGET /api/ai/status\nPúblico]
    Auth[POST /auth/login\nPOST /auth/register\nPOST /auth/logout\n(opcional)]
    API[POST /api/v1/reports\nGET /api/v1/reports\nGET /api/v1/reports/{id}\nDELETE /api/v1/reports/{id} (futuro)]
    MW[Middleware auth\nJWT Bearer\nrequest.state.user]
    Repo[ReportRepository\nSQLite\ncommunity_reports.owner_id\nusers\ndeleted_reports]
    AI[POST /api/ai/ask\ncontexto minimizado]
  end

  UI -->|anonimo o JWT| GW
  GW --> Pub
  GW -->|Bearer token| MW
  MW -->|valida rol/propiedad| API
  API --> Repo
  Repo <--> DB[(SQLite\nusers + reports\n+ deleted_reports\n+ refresh tokens/blacklist)]
  IAUI -->|solo indicadores permitidos| API
  API --> AI

  classDef public fill:#e3f2fd,stroke:#01579b;
  classDef protected fill:#fff3e0,stroke:#e65100;
  classDef data fill:#f3e5f5,stroke:#4a148c;
  class Pub,Auth public;
  class API,MW protected;
  class IDB,Repo,DB data;
```

---

## 10. Diagrama Mermaid de sincronización y eliminación

```mermaid
flowchart TB
  subgraph DispositivoA["Dispositivo A (Usuario A)"]
    IDBA[(IndexedDB local A)]
    DelA[deleteReport local\nreport_id + version]
    SyncA[reportSync\nmerge remoto → local]
    IDBA --> DelA
    DelA --> SyncA
  end

  subgraph DispositivoB["Dispositivo B (Usuario B)"]
    IDBB[(IndexedDB local B)]
    SyncB[reportSync\nmerge remoto → local]
  end

  subgraph Backend["Backend FastAPI"]
    API[POST /api/v1/reports\nDELETE /api/v1/reports/{id} (futuro)]
    Tomb[(deleted_reports\ntombstones)]
    Repo[community_reports\nowner_id + version]
    API --> Repo
    API --> Tomb
  end

  SyncA -->|subir reporte / tombstone| API
  API -->|descender reporte / tombstone| SyncA
  API -->|descender reporte / tombstone| SyncB
  SyncB --> IDBB

  %% Regla de conflicto
  subgraph Resolucion["Resolución de conflictos (diseño)"]
    Conflict[UUID estable + version\nTombstone gana sobre recreación\ncon versión menor]
  end

  SyncA -.->|conflicto| Conflict
  SyncB -.->|conflicto| Conflict

  classDef local fill:#e3f2fd,stroke:#01579b;
  classDef backend fill:#fff3e0,stroke:#e65100;
  classDef rule fill:#f3e5f5,stroke:#4a148c;
  class IDBA,IDBB,DelA,SyncA,SyncB local;
  class API,Tomb,Repo backend;
  class Conflict rule;
```

**Notas del diagrama de sincronización y eliminación:**
- El borrado local en `Dispositivo A` genera un tombstone (cuando exista el endpoint DELETE remoto) que se sube al backend.
- El backend persiste el tombstone en `deleted_reports` y lo distribuye a `Dispositivo B` al sincronizar.
- `Dispositivo B` filtra reportes con tombstone vigente y no los reintegra localmente.
- El UUID del reporte nunca se reutiliza; el tombstone referencia ese UUID estable.
- El versionado resuelve conflictos: tombstone con versión mayor gana sobre recreación con versión menor.
- Un tombstone solo local (sin backend) no es solución suficiente del borrado distribuido.

---

## 11. Diseño de protección de datos

### 11.1 Minimización
- Solo se almacenan los campos estrictamente necesarios del reporte (categoría, descripción, coordenadas, fecha, hash).
- No se almacenan metadatos de fotografías (EXIF) ni datos personales innecesarios.
- El contexto enviado al proveedor de IA ya está minimizado y con consentimiento granular explícito por consulta (F8).

### 11.2 Consentimiento
- Consentimiento granular por consulta de IA (ya implementado en frontend, F8).
- Con identidad de backend, el consentimiento debería registrarse asociado al usuario y consulta.
- No se asume consentimiento implícito para compartir reportes entre usuarios.

### 11.3 Retención
- Fotografías: permanecen solo en IndexedDB del dispositivo; no viajan al backend.
- Reportes: retención según política de negocio pendiente; no hay borrado automático.
- Tombstones: persisten mientras el reporte esté referenciado; política de borrado físico posterior (no inmediato).

### 11.4 Acceso
- Acceso a reportes: solo propietario (`owner_id`) o rol de moderación con permiso explícito.
- Acceso a credenciales: hash almacenado, nunca texto plano, nunca expuesto en respuestas.
- Acceso a JWT: solo backend valida; cliente almacena token de acceso.

### 11.5 Eliminación
- Borrado local: `deleteReport` en IndexedDB (ya implementado, solo dispositivo).
- Borrado remoto: endpoint `DELETE` propuesto con tombstone; requiere auth y autorización por propiedad o rol.
- No se borra nada automáticamente para reportes históricos existentes.

### 11.6 Protección en tránsito y reposo
- En tránsito: TLS recomendado (proxy/WAF); CORS endurecido ya implementado (rechazo de `*` y vacíos).
- En reposo: SQLite con contraseñas hasheadas (propuesta histórica: bcrypt/argon2; implementado en F5.3: PBKDF2-HMAC-SHA256); token firmado con secreto por variable de entorno (propuesto históricamente: JWT; implementado en F5.3: HMAC-SHA256).

### 11.7 No alteración de F8
Este diseño no modifica las reglas de privacidad y consentimiento de F8 (consentimiento granular por consulta, contexto minimizado, sin proveedor real de IA).

---

## 12. Plan de pruebas (fixtures sintéticos únicamente)

| Prueba | Escenario | Fixture | Resultado esperado |
|---|---|---|---|
| Anónimo a endpoint protegido | `GET /api/v1/reports/{id}` sin token | Usuario sintético, reporte sintético | `401 Unauthorized` |
| Autenticado acceso propio | `GET /api/v1/reports/{id}` con token del propietario | Usuario A, reporte propiedad de A | `200 OK`, datos del reporte |
| Autenticado acceso ajeno | `GET /api/v1/reports/{id}` con token de usuario B | Usuario A (owner), Usuario B (solicitante) | `403 Forbidden` |
| Creación con owner_id | `POST /api/v1/reports` con token | Usuario A, reporte sintético | `201 Created`, `owner_id = id de A` |
| Listado filtra por propietario | `GET /api/v1/reports` con token | Usuario A con 2 reportes, Usuario B con 1 | Solo devuelve los 2 de A |
| Borrado propio | `DELETE /api/v1/reports/{id}` con token del propietario | Usuario A, reporte de A | `200 OK`, tombstone creado |
| Borrado ajeno denegado | `DELETE /api/v1/reports/{id}` con token de B | Usuario A (owner), Usuario B (solicitante) | `403 Forbidden` |
| Sesión expirada | Token JWT expirado | Usuario A, token expirado | `401 Unauthorized` |
| Sesión revocada | JTI en lista negra | Usuario A, token revocado | `401 Unauthorized` |
| Manipulación de identificadores | UUID aleatorio no existente | Token válido, UUID inexistente | `404 Not Found` |
| Eliminación offline → online | Borrar local, sincronizar, verificar no reaparece | Reporte en IDB + servidor | Tombstone distribuido, reporte filtrado |
| Conflicto entre versiones | Tombstone v2 vs recreación v1 | Dos dispositivos, mismo UUID | Tombstone v2 gana, recreación v1 ignorada |
| Eliminación repetida idempotente | `DELETE` mismo UUID dos veces | Reporte con tombstone existente | `200 OK` ambas veces, sin error |
| Fallo de red durante sync | Sincronización interrumpida | Reporte pendiente + corte de red | No se marca borrado; se reintenta |
| Acceso a fotografías | Intentar leer EXIF/metadatos | Foto sintética en IndexedDB | No viajan al backend; sin EXIF expuesto |
| Privacidad y minimización | Verificar campos devueltos | Reporte sintético | Solo campos necesarios, sin datos personales innecesarios |

**Regla:** todos los fixtures son sintéticos. No se utilizan reportes reales ni datos personales de la comunidad.

---

## 13. Riesgos y mitigaciones

| Riesgo | Gravedad | Mitigación |
|---|---|---|
| Ausencia de autenticación expone reportes, coordenadas y descripciones | Alta | Implementar auth real (JWT, bcrypt/argon2) detrás de `BAQUIANO_AUTH_ENABLED`; no modo a medias |
| No existe DELETE remoto; borrado local reaparece al sincronizar | Alta | Implementar tombstones + versionado + resolución de conflictos antes de exponer DELETE |
| Reportes históricos sin `owner_id` no tienen propietario claro | Media | Decidir política: anónimos permanentes o usuario legacy; no modificar automáticamente |
| Rate limiting en memoria no es WAF | Media | Documentar requerimiento de proxy/WAF en producción |
| Fotografías si se suben necesitan almacenamiento privado | Media | Almacenamiento privado por propietario, sin EXIF, URL firmada de corta duración |
| Secreto de token por env var; rotación/revocación pendientes | Media | Gestión de secretos, rotación de token, lista negra o versión de usuario |
| Sincronización no distingue propietario entre dispositivos | Media | Decidir visibilidad/borrado de reportes sincronizados por otro usuario |
| No hay backups ni política de retención | Media | Automatizar backups de SQLite; definir política de retención de tombstones |

---

## 14. Decisiones que requieren aprobación

1. Proveedor de identidad: propio DB + bcrypt/argon2, OIDC, u otro.
2. Activar `BAQUIANO_AUTH_ENABLED` (default `false` en prototipo).
3. Habilitar o no `POST /auth/register` (registro abierto vs usuarios fuera de banda).
4. Pértenencia grupal: ¿requerir `Community`/`Organization` o solo propiedad individual?
5. Política para reportes históricos anónimos (`owner_id = NULL`).
6. Canal de restablecimiento de contraseña (email/SMS/ninguno).
7. Política de almacenamiento de fotografías (si se añade subida al backend).
8. Política de backups y retención de SQLite/tombstones.

---

## 15. Archivos que sería necesario modificar (futura implementación, sin tocar F3G-2/F6/F8 funcionalmente)

### Backend
- `backend/app/main.py`: middleware/dependencia de auth, rutas de auth (`/auth/*`), protección condicional de endpoints de reportes.
- `backend/app/repository.py`: tabla `users`, relación `owner_id` en `community_reports`, tabla `deleted_reports`, operaciones de autenticación y tombstones.
- `backend/app/ai_routes.py`: asociar consentimiento de contexto comunitario al usuario autenticado (opcional, sin cambiar allowlist ni proveedor).
- `backend/app/ai_service.py`: sin cambios funcionales.
- `backend/README.md`: documentar variables de entorno de auth y modo protegido.
- `backend/tests/test_auth.py`: pruebas de autenticación y autorización (nuevo, sin tocar existentes).

### Frontend
- `src/lib/communitySync.ts`: enviar `Authorization: Bearer` cuando exista token; manejar 401/403.
- `src/lib/reportStore.ts`: añadir objeto store de tombstones local (sin modificar `deleteReport` atómico existente).
- `src/lib/reportSync.ts`: fusionar tombstones remotos y filtrar reportes borrados (sin cambiar reglas invariantes de F6).
- `src/components/AiAssistantPanel.tsx`: asociar consentimiento de IA al usuario (sin cambiar consentimiento granular por consulta).
- `src/i18n/es.ts`, `src/i18n/en.ts`: claves de error 401/403 y pantallas de login si se añaden.

### Documentación
- `README.md` / `README.en.md`: modo protegido vs modo prototipo (incremental, sin duplicar).
- `docs/BLUEPRINT_TECNICO_F9.md`: anexo F5.2 o sección de identidad/autorización (si hay necesidad documental concreta).
- `docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md`: este documento.

---

## 16. Plan de implementación por etapas

### Etapa 1 — Preparación (sin romper funcionalidad actual)
- Añadir modelo de usuario y tabla `users` en SQLite (migración aditiva).
- Añadir `owner_id` nullable en `community_reports`; reportes existentes quedan `NULL`.
- Añadir endpoint `POST /auth/login` protegido por `BAQUIANO_AUTH_ENABLED` (default `false`).
- Añadir pruebas de autenticación en `backend/tests/test_auth.py`.
- Resultado: modo actual igual; modo protegido disponible pero desactivado.

### Etapa 2 — Protección de escritura
- Requerir auth en `POST /api/v1/reports` cuando `BAQUIANO_AUTH_ENABLED=true`; asignar `owner_id`.
- Frontend envía token si existe; maneja 401.
- Resultado: escritura protegida en modo activado.

### Etapa 3 — Protección de lectura y borrado
- Requerir auth en `GET /api/v1/reports` y `GET /api/v1/reports/{id}` con validación de propiedad.
- Añadir `DELETE /api/v1/reports/{id}` con tombstone (solo propietario/rol).
- Resultado: lectura y borrado protegidos.

### Etapa 4 — Sincronización con identidad
- Frontend filtra reportes por propietario en sync; backend acepta tombstones remotos.
- Pruebas offline → online con conflictos de borrado.
- Resultado: sync consciente de propietario y borrados.

### Etapa 5 — Producción/staging
- TLS obligatorio, proxy/WAF, rate-limit de infraestructura, gestión de secretos, política de backup, rotación de JWT.
- Resultado: candidato a staging; producción solo tras validación real de auth e infraestructura.

---

## 17. Matriz de estado (VERDE / AMARILLO / ROJO)

| Área | Estado | Justificación |
|---|---|---|
| Diagnóstico de arquitectura actual | VERDE | Inspeccionado completamente: no hay usuario, roles, sesión ni auth. |
| Protección actual de reportes (sin auth) | ROJO | Cualquier cliente puede leer/crear reportes, coordenadas y descripciones sin autenticación. |
| CORS endurecido (rechazo `*`, orígenes explícitos) | VERDE | Implementado y probado (`_parse_cors_origins`, 2 pruebas nuevas, 45 pytest pass). |
| Rate limiting y tamaño de cuerpo | AMARILLO | Implementado en memoria; no sustituye WAF/infraestructura. |
| Privacidad de fotos y contexto IA | VERDE | Fotos solo en dispositivo; IA minimizada con consentimiento granular por consulta (sin proveedor real). |
| Clasificación de datos | VERDE | Documentada en esta sección (4 categorías con justificación). |
| Diseño de identidad y autenticación | AMARILLO | Documentado en este diseño; no implementado ni probado en ejecución. |
| Modelo de roles y permisos | AMARILLO | Definido en diseño; no implementado. |
| Matriz endpoint/rol/permiso | VERDE | Documentada; endpoints propuestos marcados como no existentes. |
| Diagrama Mermaid identidad/autorización | VERDE | Incluido en sección 9. |
| Diagrama Mermaid sincronización/eliminación | VERDE | Incluido en sección 10. |
| Plan de pruebas | VERDE | Documentado con fixtures sintéticos; no ejecutado. |
| Borrado sincronizado (tombstones) | AMARILLO | Diseño documentado; no implementado DELETE remoto ni tombstones. |
| Backups/recuperación SQLite | AMARILLO | Ruta configurable por env var; no hay política ni automatización. |
| Listo para pruebas locales | VERDE | `node --test tests` (63 pass), `pytest backend/tests -q` (45 pass), `npm run build` pass. |
| Listo para staging | AMARILLO | Falta auth real, TLS, CORS de staging, backups, política de borrado sincronizado. |
| Listo para producción | ROJO | Falta autenticación/autorización, HTTPS/TLS, backups validados, controles antiabuso de infraestructura y resolución segura de borrado distribuido. No se declara producción. |

### Conclusión
BAQUIANO puede evolucionar a staging con el diseño anterior, pero **no está listo para producción** mientras no existan: autenticación real, autorización por operación, HTTPS/TLS, backups/recuperación validados, y un contrato seguro de borrado sincronizado. Este documento no introduce autenticación a medias, no expone datos comunitarios para pruebas, no habilita IA ni credenciales, y no modifica F3G-2/F6/F8 funcionalmente. Sin commit ni push en esta ejecución.

---

## 18. Estado de implementacion (F5.3 / F5.4)

### 18.1 Implementado — Backend (auth real)

- **`backend/app/auth.py`**: modelo `User`, `hash_password`/`verify_password` con PBKDF2-HMAC-SHA256 (100k iters, stdlib), `issue_token`/`verify_token` con HMAC-SHA256 y comparación constante, `validate_auth_configuration`, rate limiting de login (300s / 5 fallos), `validate_password_strength`, TTL default 900s.
- **`backend/app/repository.py`**: tabla `users`, columna `owner_id` nullable en `community_reports`, tabla `deleted_reports` (tombstones, `ON CONFLICT` con `sync_status='PENDING_LOCAL'`), CRUD de usuarios, `insert_idempotent(owner_id)` con chequeo de tombstone previo, `list(owner_id)`, `user_count`, `create_tombstone`, `get_tombstone`, `list_tombstones`, `mark_tombstone_synced`.
- **`backend/app/main.py`**: startup validation (`RuntimeError` si `BAQUIANO_AUTH_ENABLED=true` sin secreto válido), `get_current_user()`/`require_auth()`, `POST /auth/login` (429 con `Retry-After: 300`), `POST /api/v1/reports` protegido (asigna `owner_id` desde token, 409 si tombstone vigente), `GET /api/v1/reports/{id}` (401/403, valida propiedad o rol global), `GET /api/v1/reports` (filtra por `owner_id`), `DELETE /api/v1/reports/{id}` (tombstone idempotente 200/403), `GET /api/v1/reports/deleted` (lista tombstones remotos), CORS `allow_headers` incluye `Authorization`, `ReportResponse.owner_id`.
- **`backend/tests/test_auth.py`**: 31 pruebas sintéticas (F5.3 + F5.4): hash/verify, tokens, configuración, secreto, rate limiting, delete propio/ajeno, idempotencia, 409, ownerless 403, moderador ownerless.
- **`backend/tests/test_f9_hardening.py`**: 2 pruebas CORS (rechazo de wildcard, cabecera Authorization).
- **`backend/tests/conftest.py`**: `sys.path` para importar `app` sin `PYTHONPATH`.
- **`docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md`**: sección 18 (este estado de implementación).

### 18.2 Implementado — Frontend (UI de login + sync de tombstones)

- **`src/lib/auth.ts`**: `readToken`/`writeToken`/`clearToken` en `localStorage`, `login()` que llama a `POST /auth/login`, valida 429 y devuelve token o error.
- **`src/components/LoginForm.tsx`**: formulario de usuario/contraseña con validación, estados de carga, errores 401/429, éxito ejecuta `onLogin()`.
- **`src/App.tsx`**: estado `isAuthenticated` (leo de `localStorage` al montar), pantalla de login cuando no hay sesión, botón de "Cerrar sesión" en el header cuando autenticado, `LoginForm` montado sobre la app.
- **`src/lib/communitySync.ts`**: header `Authorization: Bearer <token>` en `POST` y `GET` de reportes cuando existe token; obtiene `GET /api/v1/reports/deleted`, filtra reportes locales con `filterDeletedReports` y los elimina con `deleteReport`; sube tombstones locales pendientes con `DELETE` por cada uno.
- **`src/lib/reportStore.ts`**: `DB_VERSION` 2→3, tienda `deleted_reports`, `LocalTombstone`, `saveLocalTombstone`/`getLocalTombstones`/`hasLocalTombstone`, `add` sin sobrescribir, `ConstraintError` no crítico.
- **`src/lib/reportSync.ts`**: `RemoteTombstone`, `parseRemoteTombstone`, `filterDeletedReports`, `isSynced`.
- **`src/i18n/es.ts` / `src/i18n/en.ts`**: claves `auth.*` (título, subtítulo, etiquetas, botón ingresar/cerrar sesión, error, nota dispositivo).

### 18.3 Pruebas

- `pytest backend/tests`: **75/75 passing** (63 preexistentes + 12 nuevas F5.4 + las de F5.3 incluidas en test_auth.py), sin regresiones.
- `test_api.py`: 8/8 en aislamiento.
- `npm run build` (`tsc --noEmit && vite build`): pass, sin errores de TypeScript.

### 18.4 Pendiente

- Endpoint de registro `POST /auth/register` (opcional, decisión de despliegue).
- Políticas de backups y retención de SQLite/tombstones.
- Pruebas de sincronización offline → online con conflictos de tombstone.

### 18.5 Bloqueado por decisión o dependencia externa

- **Activación de auth en producción:** requiere `BAQUIANO_AUTH_SECRET`, `BAQUIANO_AUTH_ENABLED=true` y decisión de despliegue.
- **Fotografías en backend:** no viajan al backend; si se añade subida, requiere almacenamiento privado por propietario (decisión de infraestructura).
- **HTTPS/TLS:** requiere proxy/WAF de infraestructura (no implementado en código).
- **Proveedor de identidad alternativo (OIDC, etc.):** requiere decisión de negocio.

### 18.6 Archivos creados y modificados (F5.3 / F5.4)

**Creados:**
- `backend/app/auth.py`
- `backend/tests/test_auth.py`
- `src/lib/auth.ts`
- `src/components/LoginForm.tsx`

**Modificados:**
- `backend/app/main.py` (auth, endpoints protegidos, DELETE/tombstone, login con rate limiting, GET /deleted)
- `backend/app/repository.py` (users, owner_id, deleted_reports, tombstones)
- `src/lib/communitySync.ts` (Authorization header, sincronización de tombstones)
- `src/lib/reportStore.ts` (tienda de tombstones, DB v3)
- `src/lib/reportSync.ts` (tipos y funciones de tombstones remotos)
- `src/App.tsx` (estado de autenticación, pantalla de login, botón logout)
- `src/i18n/es.ts`, `src/i18n/en.ts` (claves auth)
- `docs/SEGURIDAD_IDENTIDAD_AUTORIZACION.md` (sección 18)

**Sin modificar:** F3G-2, F6, F8 funcionalmente. `main` sin cambios. Sin commits ni push.
