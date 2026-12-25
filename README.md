# BAQUIANO

PWA cartográfica comunitaria (bilingüe ES/EN) para documentar caminos rurales, visualizar infraestructura territorial y registrar obstáculos georreferenciados en el contexto de **Medellín** y **San Antonio de Prado** (**El Salado** como área piloto provisional).

> **Aviso fundamental:** BAQUIANO **no** es un navegador convencional ni certifica la transitabilidad, seguridad o acceso público de ninguna vía. Todo dato se presenta con su procedencia, fecha y limitaciones explícitas.

---

## Ejecución local

Requisitos: Node.js (`v20+`, probado con `v26.13.0`) y `npm`.

```bash
npm install
npm run dev
```

Pruebas y compilación:

```bash
node --test tests/model.test.js
npm run build
```

## Arquitectura y ejecución integrada

- **Frontend:** React + TypeScript + Vite + Leaflet. `src/App.tsx` coordina
  carga territorial, mapa, reportes locales y sincronización opcional.
- **Persistencia local:** IndexedDB `baquiano` v1, store `community_reports`.
  Los reportes se conservan sin conexión y se crean con `PENDING_LOCAL` y
  `UNVERIFIED`.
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
- **Almacenamiento:** local en **IndexedDB** (`baquiano` v1, store `community_reports`).
- **Sincronización opcional:** FastAPI mediante `VITE_BAQUIANO_API_BASE`; no sustituye el almacenamiento local.
- **Estados:** `PENDING_LOCAL` indica pendiente en el dispositivo, `SYNCED` confirma recepción del servidor y `UNVERIFIED` indica que no existe verificación en terreno.
- Los reportes comunitarios no equivalen a información oficial.

### E. Datos ilustrativos

- `public/data/demo-data.json`: 3 geometrías ficticias apagadas por defecto (`2 · Ejemplos ilustrativos`), etiquetadas inequívocamente como inventadas y nunca mezcladas con OSM ni con análisis descriptivos.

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

## Estado de implementación

Implementado: mapa territorial, PWA, persistencia local, reportes comunitarios,
categoría Animal en la vía, backend FastAPI y sincronización bidireccional
opcional.

Verificado: TypeScript, pruebas frontend, pruebas backend y sonda E2E contra una
instancia real de FastAPI con SQLite temporal.

Pendiente de verificación manual: recorrido visual completo, Cache Storage en el
navegador, recarga offline, cierre/reapertura offline y recuperación de red.

No implementado: autenticación, autorización de usuarios, despliegue público,
fotografías sincronizadas e integración funcional de IA. `src/lib/aiContext.ts`
es solo un contrato de contexto; no hay proveedor ni claves integradas.

---

## Limitaciones temporales, espaciales y metodológicas

- **Vigencia temporal:** las capas locales de barrios/veredas, red hídrica y jerarquía vial corresponden al snapshot `2014-12-17`; comunas/corregimientos a `2025-04-19`; DANE MGN a `2024`; OSM al `2026-12-24` (UTC).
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
