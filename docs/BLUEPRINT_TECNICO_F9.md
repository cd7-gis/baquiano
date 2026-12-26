# BAQUIANO - Blueprint técnico integral (F9)

> Estado: documento técnico de la implementación actual en esta rama. No describe despliegue real ni activación real de proveedor IA.

## 1. Arquitectura general

```mermaid
flowchart TB
  subgraph Device[Dispositivo usuario]
    UI[React + TypeScript + Vite\nApp.tsx / MapView / ReportForm / ReportList / AiAssistantPanel]
    SW[Service Worker / PWA\nvite-plugin-pwa + Workbox]
    IDB[(IndexedDB baquiano v2\ncommunity_reports + report_media)]
    Cache[(Cache Storage\nshell + datos territoriales permitidos)]
    UI <--> IDB
    UI --> SW
    SW --> Cache
  end

  subgraph LocalData[Datos locales/publicos del repo]
    Geo[public/data/*.json\nOSM + territorial + demo]
    Manifest[manifests/ + queries/]
  end

  subgraph Backend[Backend local opcional]
    API[FastAPI app.main]
    AIRoutes[AI routes\n/api/ai/status /api/ai/ask]
    ReportRoutes[Report routes\n/api/v1/*]
    Repo[repository.py]
    SQLite[(SQLite)]
    AIService[ai_service.py]
    API --> AIRoutes
    API --> ReportRoutes
    AIRoutes --> AIService
    ReportRoutes --> Repo --> SQLite
  end

  subgraph External[Servicios externos opcionales]
    OSMTiles[OSM tiles\nNetworkOnly]
    Provider[Proveedor IA OpenAI-compatible\nNO configurado por defecto]
  end

  UI -->|fetch GeoJSON local| Geo
  UI -->|sync opcional si VITE_BAQUIANO_API_BASE| ReportRoutes
  UI -->|consulta IA opcional| AIRoutes
  AIService -. HTTPS/localhost .-> Provider
  UI --> OSMTiles
```

## 2. Flujo de usuario

```mermaid
flowchart TD
  A[Abre BAQUIANO] --> B[Carga UI/PWA]
  B --> C[Lee datos locales/GeoJSON]
  C --> D[Renderiza mapa y capas]
  D --> E{Accion usuario}
  E -->|Crear reporte| F[Selecciona ubicacion]
  F --> G[Completa formulario + foto opcional]
  G --> H[Valida y guarda en IndexedDB]
  H --> I[Lista/mapa actualizados]
  E -->|Consultar asistente| J[Escribe pregunta]
  J --> K[Construye contexto permitido]
  K --> L{Autoriza contexto comunitario?}
  L -->|No| M[Envia solo indicadores]
  L -->|Si| N[Envia resumen anonimizado max 5]
  M --> O[POST /api/ai/ask]
  N --> O
  O --> P{Proveedor configurado y online?}
  P -->|No| Q[Estado unavailable/error neutral]
  P -->|Si| R[Respuesta con fuentes/limitaciones]
  E -->|Sin conexion| S[Mapa/reportes locales siguen]
  S --> T[IA no genera respuesta remota]
```

## 3. Roles y permisos

```mermaid
flowchart LR
  U[Usuario comunitario local] -->|usa navegador| FE[Frontend PWA]
  FE -->|crea/lee/elimina reportes locales| IDB[(IndexedDB local)]
  FE -->|sync opcional| BE[Backend]
  FE -->|consulta IA opcional| AI[Endpoint IA]
  Admin[Operador tecnico local] -->|configura env vars| BE
  Provider[Proveedor IA externo] -.->|solo si habilitado| AI

  note1[No hay autenticacion/autorizacion de usuarios en MVP]
  note2[No hay roles remotos; permisos efectivos son del dispositivo/entorno local]
```

## 4. Modelo de datos

```mermaid
classDiagram
  class CommunityReport {
    +string id (UUID)
    +ReportType type
    +string? description
    +float latitude
    +float longitude
    +datetime createdAt
    +string source = COMMUNITY_REPORT
    +string verificationStatus = UNVERIFIED
    +string syncStatus = PENDING_LOCAL|SYNCED
    +AnimalContext? animalContext
    +string? animalKind
  }

  class ReportMedia {
    +string reportId
    +Blob blob (JPEG)
    +string mimeType
    +number size
    +number width
    +number height
    +string capturedAt
  }

  class AiContext {
    +int schemaVersion
    +datetime generatedAtUtc
    +string locale
    +string[] guardrails
    +TerritorialIndicator[] indicators (allowlist)
  }

  class CommunityContextItem {
    +ReportType reportType
    +YYYY-MM-DD createdDate
    +AnimalContext? animalContext
  }

  class AiAskRequest {
    +string question
    +AiContext context
    +CommunityContext? communityContext
  }

  CommunityReport "1" --> "0..1" ReportMedia : reportId
  AiAskRequest --> AiContext
  AiAskRequest --> CommunityContextItem : optional max 5
```

## 5. Persistencia local

```mermaid
flowchart TB
  A[createReportWithMedia] --> B[Validar reporte]
  B --> C[Validar foto opcional]
  C --> D[TX readwrite: community_reports + report_media]
  D --> E[store.add(report)]
  E --> F{hay foto?}
  F -->|si| G[store.add(media)]
  F -->|no| H[solo reporte]
  G --> I{tx.oncomplete}
  H --> I
  I -->|ok| J[UI confirma guardado]
  I -->|error/abort| K[No confirmar; rollback IndexedDB]

  L[deleteReport] --> M[TX readwrite ambos stores]
  M --> N[delete report + delete media]
  N --> O{oncomplete}
  O -->|ok| P[eliminacion atomica confirmada]
  O -->|error/abort| Q[rollback]
```

## 6. Sincronización offline/online

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant IDB as IndexedDB
  participant API as FastAPI /api/v1
  participant DB as SQLite

  UI->>IDB: leer reportes PENDING_LOCAL
  alt sin conexion / backend no configurado
    UI-->>UI: mantiene local, no marca SYNCED
  else online + backend disponible
    UI->>API: POST /api/v1/reports (idempotente por UUID)
    API->>DB: insert/select
    DB-->>API: ok/conflict/same
    API-->>UI: 200/201
    UI->>IDB: markReportSynced (solo tras confirmacion valida)
  end
  Note over UI,DB: Fotos locales no se sincronizan
```

Limitaciones verificadas en navegador real (F9):

- Borrado remoto sincronizado (`DELETE` con tombstone): disponible cuando `BAQUIANO_AUTH_ENABLED=true`. Los borrados se propagan entre dispositivos mediante `GET /api/v1/reports/deleted`.
- La transmisión de pendientes es automática al iniciar y al recuperar conexión; no hay confirmación por reporte. El único consentimiento explícito implementado es el de contexto comunitario del asistente de IA.
- La sincronización no mueve fotografías: `report_media` permanece solo en el
  dispositivo.

## 7. Backend y API

```mermaid
flowchart LR
  C[Cliente] --> H[/GET /api/v1/health/]
  C --> R1[/POST /api/v1/reports/]
  C --> R2[/GET /api/v1/reports/]
  C --> R3[/GET /api/v1/reports/{id}/]
  C --> A1[/GET /api/ai/status/]
  C --> A2[/POST /api/ai/ask/]

  R1 --> V[Validacion Pydantic + limites]
  R2 --> V
  R3 --> V
  A2 --> V2[Allowlist indicadores + consentimiento comunitario estricto]
  A2 --> RL[Rate limit]
  A2 --> T[Timeout + sin reintentos]
  V2 --> S[ai_service]
  S --> P{Proveedor configurado}
  P -->|no| U[503 unavailable]
  P -->|si| X[Llamada HTTPS]
```

## 8. Integración de IA

```mermaid
flowchart TD
  Q[Pregunta usuario] --> Ctx[buildAiContext stats ya calculadas]
  Ctx --> Allow[Filtrar 11 indicadores permitidos\nexcluir community_reports_local_count]
  Allow --> Opt{Consentimiento explicito por consulta?}
  Opt -->|No| Payload[Payload sin reportes comunitarios]
  Opt -->|Si| Min[Minimizar max 5: tipo+fecha+contexto animal opcional]
  Min --> Payload
  Payload --> API[/api/ai/ask/]
  API --> Guard[Guardrails backend + schema estricto]
  Guard --> Prov{Proveedor real configurado}
  Prov -->|No| Unavailable[Respuesta unavailable, sin simulacion]
  Prov -->|Si| Model[Modelo]
  Model --> Resp[answer + sources servidor + limitations + timestamp]
```

## 9. Seguridad y privacidad

```mermaid
flowchart LR
  A[Datos sensibles] --> B[No secretos en repo]
  A --> C[No API keys en frontend]
  A --> D[No logs de claves]
  A --> E[No fotos/coords/IDs/descripciones al proveedor IA]
  F[Entrada usuario/contexto] --> G[Validacion Pydantic extra=forbid]
  G --> H[Allowlist indicadores]
  G --> I[Limites tamaño/rate/timeout]
  J[Proveedor IA] --> K[HTTPS obligatorio salvo localhost]
```

## 10. Fuentes geoespaciales

```mermaid
flowchart TB
  OSM[OpenStreetMap/Overpass\nODbL 1.0] --> L1[Caminos + equipamientos]
  GM[GeoMedellin DAP/Catastro\nlicencias por capa] --> L2[Barrios/veredas/comunas/malla/red hidrica]
  DANE[DANE MGN 2024\ncita obligatoria] --> L3[Municipios Antioquia]
  COM[Comunidad local\nIndexedDB] --> L4[Reportes no verificados]
  DEMO[demo-data.json] --> L5[Ejemplos ficticios aislados]

  L1 --> APP[Mapa/estadisticas]
  L2 --> APP
  L3 --> APP
  L4 --> APP
  L5 --> APP

  note[No mezclar fuentes; no afirmar riesgo/transitabilidad; respetar licencias]
```

## 11. Despliegue y configuración

```mermaid
flowchart TB
  Dev[Desarrollo local] --> FE[frontend: npm run dev/build]
  Dev --> BE[backend: uvicorn app.main:app --app-dir backend]
  FE --> EnvFE[VITE_BAQUIANO_API_BASE]
  BE --> EnvBE[BAQUIANO_DB_PATH / CORS / AI_*]
  BE --> DB[(SQLite local/ruta configurada)]
  BE -. opcional .-> AI[Proveedor IA real]
  note[No hay despliegue real ejecutado en F9.
No declarar producción sin infraestructura + credenciales + pruebas reales.]
```
