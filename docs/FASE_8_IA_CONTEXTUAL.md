# FASE 8 — IA contextual territorial (BAQUIANO)

## Estado
- **F8 implementada (código):** interfaz de asistente territorial, contexto territorial estructurado, endpoint backend, validación/sanitización, consentimiento comunitario por consulta, manejo offline/online y documentación.
- **F8 activada con proveedor real:** **NO** (pendiente). No existe credencial/configuración real verificada en este entorno. El sistema responde `unavailable` sin simular IA.

## Objetivo y límites
El asistente explica indicadores territoriales ya calculados (conteos OSM, cobertura de atributos, clasificación educativa espacial, contexto territorial local) con fuentes, fechas y limitaciones.

No hace: predicción de deslizamientos, diagnóstico de amenazas, evaluación de riesgo, certificación de estabilidad/transitabilidad/seguridad, alertas de emergencia, evacuación, ni recomendaciones de seguridad física basadas en inferencias no verificadas. Ante evidencia insuficiente responde con incertidumbre explícita.

## Arquitectura
```mermaid
flowchart LR
  U[Usuario] --> UI[Panel Asistente territorial\nReact]
  UI --> Ctx[Context Builder\naiContext.ts + aiAssistant.ts]
  Ctx -->|indicadores permitidos + pregunta\n(+ resumen comunitario autorizado opcional)| API[FastAPI /api/ai/ask]
  API --> Val[Validación Pydantic\nallowlist + límites]
  Val --> Svc[ai_service.py\nprompt fijo + filtro allowlist]
  Svc -->|HTTPS / localhost dev| LLM[Proveedor OpenAI-compatible]
  LLM --> Svc
  Svc --> API
  API --> UI
  UI -->|fuentes + limitaciones + timestamp| U
```

## Flujo de consulta
```mermaid
sequenceDiagram
  participant U as Usuario
  participant UI as Frontend
  participant API as Backend
  participant P as Proveedor IA
  U->>UI: Escribe pregunta
  UI->>UI: Construye contexto (11 indicadores permitidos)
  UI->>UI: Consentimiento comunitario por consulta (opcional)
  UI->>API: POST /api/ai/ask
  API->>API: Valida esquema, allowlist, límites
  alt proveedor no configurado
    API-->>UI: 503 status=unavailable (sin simulación)
  else configurado
    API->>P: prompt sistema + contexto mínimo
    P-->>API: JSON answer/used_indicator_ids/insufficient_evidence
    API->>API: filtra IDs usados y construye fuentes del catálogo servidor
    API-->>UI: respuesta + fuentes + limitaciones + timestamps
  end
```

## Contexto autorizado
Indicadores permitidos (allowlist): `osm_roads_count`, `osm_roads_length_km`, `osm_roads_with_name_pct`, `osm_education_rural_count`, `osm_education_urban_count`, `osm_education_unclassified_count`, `osm_health_count`, `osm_bridges_count`, `osm_fords_count`, `local_barrios_official_count`, `local_veredas_official_count`.

Excluido siempre del proveedor: `community_reports_local_count` y cualquier dato local de reportes por defecto.

## Consentimiento comunitario (por consulta)
- Desactivado por defecto.
- Si el usuario autoriza explícitamente, el frontend envía solo un resumen mínimo anonimizado de reportes seleccionados (máx. 5): `reportType`, `createdDate` y opcional `animalContext`.
- Nunca se envían: fotos, coordenadas, IDs, descripciones, nombres ni datos personales.
- El backend rechaza campos extra y solo acepta el esquema mínimo.
- La autorización no se persiste como permiso permanente.

```mermaid
flowchart TD
  A[Reportes locales IndexedDB] --> B{¿Usuario autoriza esta consulta?}
  B -- No --> C[No se incluye contexto comunitario]
  B -- Sí --> D[Selecciona hasta 5 reportes]
  D --> E[Minimizar: tipo + fecha (+ contexto animal)]
  E --> F[Enviar al backend]
  F --> G[Backend valida esquema estricto]
```

## Offline / online
```mermaid
stateDiagram-v2
  [*] --> Online
  Online --> Offline: pierde conexión
  Offline --> Online: recupera conexión
  Offline: mapa/datos locales/reportes disponibles
  Offline: IA no genera respuestas
  Offline: pregunta queda en borrador local de sesión
  Online: permite enviar consulta al backend
  Online: si proveedor no configurado => unavailable
```

## Seguridad y privacidad
- Claves solo en backend (env vars). Frontend nunca recibe ni envía API keys.
- HTTPS obligatorio salvo localhost.
- Timeout y tamaño máximo de respuesta limitados.
- Sin reintentos automáticos.
- Rate limiting en `/api/ai/ask`.
- Contexto/guardrails del cliente no controlan reglas del sistema.
- Fuentes citadas salen del catálogo del servidor (no del modelo/cliente).
- No se registran claves ni contenido sensible.

## Endpoints
- `GET /api/ai/status` → `{status: available|unavailable, provider_configured: bool}`
- `POST /api/ai/ask` → `{status, answer, sources, data_timestamp, limitations, insufficient_evidence, generated_at}`

## Variables de entorno (backend)
- `BAQUIANO_AI_ENABLED` (`true` para habilitar)
- `BAQUIANO_AI_PROVIDER` (`openai_compatible`)
- `BAQUIANO_AI_BASE_URL` (HTTPS, excepto localhost)
- `BAQUIANO_AI_API_KEY`
- `BAQUIANO_AI_MODEL`
- `BAQUIANO_AI_TIMEOUT_SECONDS` (5..30, default 20)
- `BAQUIANO_AI_RATE_LIMIT_PER_MINUTE` (default 8)

## Activación real (pendiente)
Para declarar F8 activada con proveedor real se requiere: credencial válida configurada en entorno seguro, prueba real autorizada y evidencia de respuesta del proveedor. Mientras tanto, F8 queda implementada pero no activada.
