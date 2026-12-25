/**
 * Cálculo descriptivo y reproducible de indicadores territoriales de BAQUIANO.
 *
 * Reglas:
 * - Función pura sin dependencias DOM ni de i18n (compatible con `node --test`).
 * - Longitudes de vías OSM estimadas sobre WGS84 (EPSG:4326) mediante Haversine
 *   (R = 6371 km). No equivale a medición catastral oficial ni a transitabilidad.
 * - Fuentes estrictamente separadas: vías OSM, equipamientos OSM, contexto
 *   territorial local (DANE / GeoMedellín) y reportes comunitarios locales.
 */

export type StatHighwayClass =
  | 'track'
  | 'path'
  | 'bridleway'
  | 'unclassified'
  | 'footway'
  | 'steps'

const STAT_HIGHWAY_ORDER: StatHighwayClass[] = [
  'track',
  'path',
  'bridleway',
  'unclassified',
  'footway',
  'steps',
]

export interface StatOsmWay {
  id: number
  cls: StatHighwayClass
  latlngs: [number, number][]
  tags: Record<string, string>
}

export interface StatOsmDataset {
  ways: StatOsmWay[]
  osmBase: string | null
}

export interface StatEquipmentDataset {
  osmBase: string | null
  missingGeometryCount?: number
  categoryCounts: {
    education: number
    health: number
    bridge: number
    ford: number
  }
}

export interface StatEducationClassification {
  totalEducation: number
  counts: {
    rural: number
    urban: number
    unclassified: number
  }
  medellinCounts?: {
    total: number
    rural: number
    urban: number
    unclassified: number
  }
  outsideMedellinCount?: number
  sanAntonioDePradoCounts: {
    rural: number
    urban: number
    unclassified: number
  }
}

export interface StatGeoJsonCollection {
  features: Array<{
    properties: Record<string, unknown>
  }>
}

export interface StatTerritorialBundle {
  municipalities: StatGeoJsonCollection | null
  comunasCorregimientos: StatGeoJsonCollection | null
  barriosVeredas: StatGeoJsonCollection | null
  hydrography: StatGeoJsonCollection | null
  localRoads: StatGeoJsonCollection | null
  educationClassification: StatEducationClassification | null
}

export interface ClassStat {
  cls: StatHighwayClass
  count: number
  lengthKm: number
  lengthPct: number
}

export interface TerritorialStatsSummary {
  osmRoads: {
    available: boolean
    osmBase: string | null
    totalWays: number
    validGeometryWays: number
    invalidGeometryWays: number
    totalLengthKm: number
    byClass: ClassStat[]
    withNameCount: number
    withNamePct: number
    withSurfaceCount: number
    withSurfacePct: number
    withAccessCount: number
    withAccessPct: number
  }
  equipments: {
    available: boolean
    osmBase: string | null
    educationTotal: number
    educationMedellinTotal: number | null
    educationRural: number | null
    educationUrban: number | null
    educationUnclassified: number | null
    educationOutsideMedellin: number | null
    missingGeometryCount: number
    sapEducationRural: number | null
    sapEducationUnclassified: number | null
    health: number
    bridges: number
    fords: number
  }
  territorialContext: {
    municipalitiesCount: number | null
    comunasCount: number | null
    corregimientosCount: number | null
    barriosCount: number | null
    veredasCount: number | null
    barriosOfficialCount: number | null
    veredasOfficialCount: number | null
    specialUnitsCount: number | null
    barriosVeredasTotalCount: number | null
    hydrographyCount: number | null
    hydrographyLengthKm: number | null
    localRoadsCount: number | null
    localRoadsLengthKm: number | null
  }
  communityReports: {
    total: number
  }
}

const EARTH_RADIUS_KM = 6371

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180
}

export function isValidLatLng(lat: number, lon: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  )
}

export function haversineDistanceKm(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  if (!isValidLatLng(a[0], a[1]) || !isValidLatLng(b[0], b[1])) {
    return 0
  }
  const dLat = toRadians(b[0] - a[0])
  const dLon = toRadians(b[1] - a[1])
  const lat1 = toRadians(a[0])
  const lat2 = toRadians(b[0])

  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function computePolylineLengthKm(
  latlngs: readonly [number, number][],
): { valid: boolean; lengthKm: number } {
  if (!Array.isArray(latlngs) || latlngs.length < 2) {
    return { valid: false, lengthKm: 0 }
  }
  for (const pt of latlngs) {
    if (!Array.isArray(pt) || pt.length < 2 || !isValidLatLng(pt[0], pt[1])) {
      return { valid: false, lengthKm: 0 }
    }
  }
  let sum = 0
  for (let i = 1; i < latlngs.length; i += 1) {
    sum += haversineDistanceKm(latlngs[i - 1], latlngs[i])
  }
  return { valid: true, lengthKm: sum }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((part / total) * 1000) / 10
}

function sumLengthKmFromMeters(col: StatGeoJsonCollection | null): number | null {
  if (!col) return null
  let meters = 0
  for (const f of col.features ?? []) {
    const raw = f?.properties?.lengthM
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      meters += raw
    }
  }
  return round2(meters / 1000)
}

export function computeTerritorialStats(params: {
  osm: StatOsmDataset | null
  equipments: StatEquipmentDataset | null
  territorial: StatTerritorialBundle | null
  communityReportCount: number
}): TerritorialStatsSummary {
  const { osm, equipments, territorial, communityReportCount } = params

  const classMap = new Map<StatHighwayClass, { count: number; lengthKm: number }>()
  for (const cls of STAT_HIGHWAY_ORDER) {
    classMap.set(cls, { count: 0, lengthKm: 0 })
  }

  let totalWays = 0
  let validGeometryWays = 0
  let invalidGeometryWays = 0
  let totalLengthKm = 0
  let withNameCount = 0
  let withSurfaceCount = 0
  let withAccessCount = 0

  if (osm) {
    for (const way of osm.ways ?? []) {
      totalWays += 1
      const geom = computePolylineLengthKm(way.latlngs)
      if (geom.valid) {
        validGeometryWays += 1
        totalLengthKm += geom.lengthKm
      } else {
        invalidGeometryWays += 1
      }

      const bucket = classMap.get(way.cls)
      if (bucket) {
        bucket.count += 1
        bucket.lengthKm += geom.lengthKm
      }

      const tags = way.tags ?? {}
      if (typeof tags.name === 'string' && tags.name.trim().length > 0) {
        withNameCount += 1
      }
      if (typeof tags.surface === 'string' && tags.surface.trim().length > 0) {
        withSurfaceCount += 1
      }
      if (typeof tags.access === 'string' && tags.access.trim().length > 0) {
        withAccessCount += 1
      }
    }
  }

  const roundedTotalKm = round2(totalLengthKm)
  const byClass: ClassStat[] = STAT_HIGHWAY_ORDER.map((cls) => {
    const b = classMap.get(cls) ?? { count: 0, lengthKm: 0 }
    const km = round2(b.lengthKm)
    return {
      cls,
      count: b.count,
      lengthKm: km,
      lengthPct: pct(km, roundedTotalKm),
    }
  })

  const eduCls = territorial?.educationClassification ?? null
  const cc = territorial?.comunasCorregimientos?.features ?? null
  const bv = territorial?.barriosVeredas?.features ?? null

  const barriosOfficialCount = bv
    ? bv.filter((f) => f.properties?.unitType === 'barrio').length
    : null
  const veredasOfficialCount = bv
    ? bv.filter((f) => f.properties?.unitType === 'vereda').length
    : null
  const specialUnitsCount =
    bv !== null && barriosOfficialCount !== null && veredasOfficialCount !== null
      ? bv.length - barriosOfficialCount - veredasOfficialCount
      : null

  return {
    osmRoads: {
      available: osm !== null,
      osmBase: osm?.osmBase ?? null,
      totalWays,
      validGeometryWays,
      invalidGeometryWays,
      totalLengthKm: roundedTotalKm,
      byClass,
      withNameCount,
      withNamePct: pct(withNameCount, totalWays),
      withSurfaceCount,
      withSurfacePct: pct(withSurfaceCount, totalWays),
      withAccessCount,
      withAccessPct: pct(withAccessCount, totalWays),
    },
    equipments: {
      available: equipments !== null,
      osmBase: equipments?.osmBase ?? null,
      educationTotal:
        eduCls?.totalEducation ?? equipments?.categoryCounts.education ?? 0,
      educationMedellinTotal: eduCls?.medellinCounts
        ? eduCls.medellinCounts.total
        : null,
      educationRural: eduCls
        ? (eduCls.medellinCounts?.rural ?? eduCls.counts.rural)
        : null,
      educationUrban: eduCls
        ? (eduCls.medellinCounts?.urban ?? eduCls.counts.urban)
        : null,
      educationUnclassified: eduCls
        ? (eduCls.medellinCounts?.unclassified ?? eduCls.counts.unclassified)
        : null,
      educationOutsideMedellin:
        typeof eduCls?.outsideMedellinCount === 'number'
          ? eduCls.outsideMedellinCount
          : null,
      missingGeometryCount: equipments?.missingGeometryCount ?? 0,
      sapEducationRural: eduCls ? eduCls.sanAntonioDePradoCounts.rural : null,
      sapEducationUnclassified: eduCls
        ? eduCls.sanAntonioDePradoCounts.unclassified
        : null,
      health: equipments?.categoryCounts.health ?? 0,
      bridges: equipments?.categoryCounts.bridge ?? 0,
      fords: equipments?.categoryCounts.ford ?? 0,
    },
    territorialContext: {
      municipalitiesCount: territorial?.municipalities?.features.length ?? null,
      comunasCount: cc
        ? cc.filter((f) => f.properties?.kind === 'comuna').length
        : null,
      corregimientosCount: cc
        ? cc.filter((f) => f.properties?.kind === 'corregimiento').length
        : null,
      barriosCount: bv
        ? bv.filter((f) => Number(f.properties?.subtipo) === 1).length
        : null,
      veredasCount: bv
        ? bv.filter((f) => Number(f.properties?.subtipo) === 2).length
        : null,
      barriosOfficialCount,
      veredasOfficialCount,
      specialUnitsCount,
      barriosVeredasTotalCount: bv ? bv.length : null,
      hydrographyCount: territorial?.hydrography?.features.length ?? null,
      hydrographyLengthKm: sumLengthKmFromMeters(territorial?.hydrography ?? null),
      localRoadsCount: territorial?.localRoads?.features.length ?? null,
      localRoadsLengthKm: sumLengthKmFromMeters(territorial?.localRoads ?? null),
    },
    communityReports: {
      total: Math.max(0, Math.trunc(communityReportCount || 0)),
    },
  }
}
