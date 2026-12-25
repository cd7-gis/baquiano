/**
 * Contrato de contexto territorial estructurado para futura asistencia de IA.
 *
 * REGLAS DE DISEÑO:
 * - No conecta ni importa ningún proveedor de IA (solo contrato puro en memoria).
 * - Recibe únicamente indicadores ya calculados por `computeTerritorialStats()`,
 *   nunca geometrías crudas masivas ni números inventados.
 * - Cada indicador declara explícitamente su ámbito geográfico, fuente, fecha,
 *   método de cálculo, estado de verificación/clasificación, cobertura y límites.
 */

import type { TerritorialStatsSummary } from './networkStats.ts'

export type AiLocale = 'es' | 'en'

export type ClassificationStatus =
  | 'OSM_UNVERIFIED'
  | 'SPATIAL_MATCH_REFERENCE_ONLY'
  | 'OFFICIAL_REFERENCE_LOCAL'
  | 'COMMUNITY_UNVERIFIED_LOCAL'
  | 'UNAVAILABLE'

export type DataCoverage =
  | 'EXPLORATORY_AOI'
  | 'TECHNICAL_BBOX_F3B'
  | 'SAN_ANTONIO_DE_PRADO'
  | 'MEDELLIN_MUNICIPAL'
  | 'ANTIOQUIA_DEPARTMENT'
  | 'DEVICE_LOCAL_ONLY'
  | 'UNAVAILABLE'

export interface TerritorialIndicator {
  readonly indicatorId: string
  readonly label: string
  readonly value: number | null
  readonly unit: string
  readonly geographicScope: string
  readonly source: string
  readonly sourceDate: string | null
  readonly calculationMethod: string
  readonly limitations: string
  readonly classificationStatus: ClassificationStatus
  readonly dataCoverage: DataCoverage
}

export interface BaquianoAiContext {
  readonly schemaVersion: 1
  readonly generatedAtUtc: string
  readonly locale: AiLocale
  readonly guardrails: readonly string[]
  readonly indicators: readonly TerritorialIndicator[]
}

const GUARDRAILS_ES: readonly string[] = [
  'Explicar los indicadores territoriales en lenguaje comprensible sin jerga innecesaria.',
  'Responder únicamente con base en los indicadores presentes en este contexto verificable.',
  'Diferenciar siempre entre datos de OpenStreetMap, fuentes institucionales (DANE/GeoMedellín) y reportes comunitarios no verificados.',
  'Reconocer explícitamente cuando un valor es null (no disponible) o cuando el ámbito es incompleto.',
  'Comunicar las limitaciones temporales, espaciales y metodológicas de cada indicador.',
  'Nunca inferir ni afirmar que una vía es segura, accesible o transitable.',
  'Prohibido inventar estadísticas, conteos, longitudes o porcentajes ausentes del contexto.',
]

const GUARDRAILS_EN: readonly string[] = [
  'Explain territorial indicators in plain, accessible language.',
  'Answer strictly using the indicators provided in this verifiable context.',
  'Always distinguish OpenStreetMap data, institutional sources (DANE/GeoMedellín), and unverified community reports.',
  'Explicitly acknowledge null (unavailable) values and incomplete territorial scopes.',
  'State the temporal, spatial, and methodological limitations of every indicator.',
  'Never infer or claim that any path is safe, accessible, or passable.',
  'Never fabricate statistics, counts, lengths, or percentages absent from this context.',
]

export function buildAiContext(
  stats: TerritorialStatsSummary,
  locale: AiLocale,
  generatedAtUtc = new Date().toISOString(),
): BaquianoAiContext {
  const isEs = locale === 'es'
  const roadsAvailable = stats.osmRoads.available
  const equipAvailable = stats.equipments.available
  const ctx = stats.territorialContext

  const indicators: TerritorialIndicator[] = [
    {
      indicatorId: 'osm_roads_count',
      label: isEs ? 'Vías OSM registradas' : 'Recorded OSM ways',
      value: roadsAvailable ? stats.osmRoads.totalWays : null,
      unit: isEs ? 'vías' : 'ways',
      geographicScope: 'AOI exploratorio (6.15,-75.75,6.30,-75.55)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.osmRoads.osmBase,
      calculationMethod: 'Conteo directo de ways en las 6 clases highway consultadas',
      limitations: isEs
        ? 'Consulta exploratoria; excluye residential/service y carece de contraste out count.'
        : 'Exploratory query; excludes residential/service and lacks out count verification.',
      classificationStatus: roadsAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: roadsAvailable ? 'EXPLORATORY_AOI' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_roads_length_km',
      label: isEs ? 'Longitud estimada de caminos OSM' : 'Estimated OSM path length',
      value: roadsAvailable ? stats.osmRoads.totalLengthKm : null,
      unit: 'km',
      geographicScope: 'AOI exploratorio (6.15,-75.75,6.30,-75.55)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.osmRoads.osmBase,
      calculationMethod: 'Haversine sobre WGS84 (EPSG:4326, R=6371 km)',
      limitations: isEs
        ? 'Estimación geodésica; no equivale a medición catastral ni a red transitable.'
        : 'Geodesic estimate; not a cadastral measurement or passable network.',
      classificationStatus: roadsAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: roadsAvailable ? 'EXPLORATORY_AOI' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_roads_with_name_pct',
      label: isEs ? 'Porcentaje de vías OSM con nombre' : 'Share of OSM ways with name',
      value: roadsAvailable ? stats.osmRoads.withNamePct : null,
      unit: '%',
      geographicScope: 'AOI exploratorio (6.15,-75.75,6.30,-75.55)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.osmRoads.osmBase,
      calculationMethod: 'withNameCount / totalWays * 100',
      limitations: isEs
        ? 'La ausencia de etiqueta indica falta de dato en OSM, no ausencia física.'
        : 'A missing tag indicates absent OSM data, not physical absence.',
      classificationStatus: roadsAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: roadsAvailable ? 'EXPLORATORY_AOI' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_education_rural_count',
      label: isEs ? 'Educación OSM en polígonos de vereda' : 'OSM education in vereda polygons',
      value: equipAvailable ? stats.equipments.educationRural : null,
      unit: isEs ? 'establecimientos' : 'facilities',
      geographicScope: 'Medellín dentro de bbox técnico (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (ODbL 1.0) + GeoMedellín OD234_42850 (CC BY-SA 4.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Intersección espacial exacta en EPSG:9377 contra subtipo_ba=2 numérico',
      limitations: isEs
        ? 'Correspondencia espacial contra cartografía 2014; no certifica ruralidad oficial ni operación.'
        : 'Spatial match against 2014 reference polygons; does not certify official rurality or operation.',
      classificationStatus:
        equipAvailable && stats.equipments.educationRural !== null
          ? 'SPATIAL_MATCH_REFERENCE_ONLY'
          : 'UNAVAILABLE',
      dataCoverage:
        equipAvailable && stats.equipments.educationRural !== null
          ? 'TECHNICAL_BBOX_F3B'
          : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_education_urban_count',
      label: isEs ? 'Educación OSM en polígonos de barrio' : 'OSM education in barrio polygons',
      value: equipAvailable ? stats.equipments.educationUrban : null,
      unit: isEs ? 'establecimientos' : 'facilities',
      geographicScope: 'Medellín dentro de bbox técnico (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (ODbL 1.0) + GeoMedellín OD234_42850 (CC BY-SA 4.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Intersección espacial exacta en EPSG:9377 contra subtipo_ba=1 numérico',
      limitations: isEs
        ? 'Correspondencia espacial; no constituye inventario oficial completo.'
        : 'Spatial match only; not a complete official inventory.',
      classificationStatus:
        equipAvailable && stats.equipments.educationUrban !== null
          ? 'SPATIAL_MATCH_REFERENCE_ONLY'
          : 'UNAVAILABLE',
      dataCoverage:
        equipAvailable && stats.equipments.educationUrban !== null
          ? 'TECHNICAL_BBOX_F3B'
          : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_education_unclassified_count',
      label: isEs
        ? 'Educación OSM sin clasificación concluyente'
        : 'OSM education with inconclusive classification',
      value: equipAvailable ? stats.equipments.educationUnclassified : null,
      unit: isEs ? 'establecimientos' : 'facilities',
      geographicScope: 'Bbox técnico F3B (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (ODbL 1.0) + GeoMedellín OD234_42850 (CC BY-SA 4.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Elementos fuera de Medellín, en AUC/AE/Inst/SN o en conflicto de límites',
      limitations: isEs
        ? 'No debe forzarse a rural ni urbana.'
        : 'Must not be forced into rural or urban.',
      classificationStatus:
        equipAvailable && stats.equipments.educationUnclassified !== null
          ? 'SPATIAL_MATCH_REFERENCE_ONLY'
          : 'UNAVAILABLE',
      dataCoverage:
        equipAvailable && stats.equipments.educationUnclassified !== null
          ? 'TECHNICAL_BBOX_F3B'
          : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_health_count',
      label: isEs ? 'Servicios de salud OSM' : 'OSM health facilities',
      value: equipAvailable ? stats.equipments.health : null,
      unit: isEs ? 'establecimientos' : 'facilities',
      geographicScope: 'Bbox técnico F3B (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Conteo directo de amenity=hospital|clinic',
      limitations: isEs
        ? 'La ausencia en OSM no demuestra ausencia en el territorio.'
        : 'Absence in OSM does not imply absence on the ground.',
      classificationStatus: equipAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: equipAvailable ? 'TECHNICAL_BBOX_F3B' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_bridges_count',
      label: isEs ? 'Puentes OSM' : 'OSM bridges',
      value: equipAvailable ? stats.equipments.bridges : null,
      unit: isEs ? 'estructuras' : 'features',
      geographicScope: 'Bbox técnico F3B (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Conteo directo de man_made=bridge y way[bridge!=no]',
      limitations: isEs
        ? 'No equivale a cantidad de vías ni certifica estado estructural.'
        : 'Not equivalent to road count and does not certify structural condition.',
      classificationStatus: equipAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: equipAvailable ? 'TECHNICAL_BBOX_F3B' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'osm_fords_count',
      label: isEs ? 'Vados OSM' : 'OSM fords',
      value: equipAvailable ? stats.equipments.fords : null,
      unit: isEs ? 'cruces' : 'crossings',
      geographicScope: 'Bbox técnico F3B (6.15,-75.72,6.30,-75.58)',
      source: 'OpenStreetMap (Overpass API, ODbL 1.0)',
      sourceDate: stats.equipments.osmBase,
      calculationMethod: 'Conteo directo de ford!=no',
      limitations: isEs
        ? 'No indica caudal ni seguridad de cruce.'
        : 'Does not indicate water level or crossing safety.',
      classificationStatus: equipAvailable ? 'OSM_UNVERIFIED' : 'UNAVAILABLE',
      dataCoverage: equipAvailable ? 'TECHNICAL_BBOX_F3B' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'local_barrios_official_count',
      label: isEs ? 'Barrios oficiales en capa local' : 'Official barrios in local layer',
      value: ctx.barriosOfficialCount,
      unit: isEs ? 'polígonos' : 'polygons',
      geographicScope: 'Medellín',
      source: 'GeoMedellín OD234_42850 (CC BY-SA 4.0)',
      sourceDate: '2014-12-17',
      calculationMethod: "Conteo de entidades con unitType === 'barrio' (codigo numérico, subtipo 1)",
      limitations: isEs
        ? 'De 332 polígonos totales, 249 son barrios, 52 veredas y 31 áreas especiales/sin nombre (agrupadas en subtipos 271/61).'
        : 'Out of 332 total polygons, 249 are barrios, 52 veredas, and 31 special/unnamed areas (grouped as 271/61 subtypes).',
      classificationStatus:
        ctx.barriosOfficialCount !== null ? 'OFFICIAL_REFERENCE_LOCAL' : 'UNAVAILABLE',
      dataCoverage: ctx.barriosOfficialCount !== null ? 'MEDELLIN_MUNICIPAL' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'local_veredas_official_count',
      label: isEs ? 'Veredas oficiales en capa local' : 'Official veredas in local layer',
      value: ctx.veredasOfficialCount,
      unit: isEs ? 'polígonos' : 'polygons',
      geographicScope: 'Medellín',
      source: 'GeoMedellín OD234_42850 (CC BY-SA 4.0)',
      sourceDate: '2014-12-17',
      calculationMethod: "Conteo de entidades con unitType === 'vereda' (codigo numérico, subtipo 2)",
      limitations: isEs
        ? 'Cartografía de referencia 2014; excluye cabeceras AUC y áreas de expansión AE.'
        : '2014 reference cartography; excludes AUC urban headers and AE expansion areas.',
      classificationStatus:
        ctx.veredasOfficialCount !== null ? 'OFFICIAL_REFERENCE_LOCAL' : 'UNAVAILABLE',
      dataCoverage: ctx.veredasOfficialCount !== null ? 'MEDELLIN_MUNICIPAL' : 'UNAVAILABLE',
    },
    {
      indicatorId: 'community_reports_local_count',
      label: isEs ? 'Reportes comunitarios locales' : 'Local community reports',
      value: stats.communityReports.total,
      unit: isEs ? 'reportes' : 'reports',
      geographicScope: isEs ? 'Dispositivo actual' : 'Current device',
      source: 'IndexedDB local (COMMUNITY_REPORT)',
      sourceDate: generatedAtUtc,
      calculationMethod: 'Conteo directo en store local community_reports',
      limitations: isEs
        ? 'Reportes no verificados; nunca se suman como infraestructura confirmada.'
        : 'Unverified reports; never counted as confirmed infrastructure.',
      classificationStatus: 'COMMUNITY_UNVERIFIED_LOCAL',
      dataCoverage: 'DEVICE_LOCAL_ONLY',
    },
  ]

  return {
    schemaVersion: 1,
    generatedAtUtc,
    locale,
    guardrails: isEs ? GUARDRAILS_ES : GUARDRAILS_EN,
    indicators,
  }
}
