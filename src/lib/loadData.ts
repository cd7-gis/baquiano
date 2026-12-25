import { asHighwayClass, type HighwayClass } from './classify'

/** Way de OSM ya normalizado para dibujar. Conserva el id y todas las etiquetas. */
export interface OsmWay {
  id: number
  cls: HighwayClass
  latlngs: [number, number][]
  tags: Record<string, string>
}

export interface OsmDataset {
  ways: OsmWay[]
  osmBase: string | null
  generator: string | null
}

export interface DemoFeature {
  name: string
  note: string
  latlngs: [number, number][]
}

interface RawWay {
  type: string
  id: number
  geometry?: { lat: number; lon: number }[]
  tags?: Record<string, string>
}

interface RawOverpass {
  elements?: RawWay[]
  generator?: string
  osm3s?: { timestamp_osm_base?: string }
}

/**
 * Carga la copia exacta de la respuesta Overpass.
 * Devuelve null si el paquete no esta presente: no se inventa nada.
 */
export async function loadOsmDataset(): Promise<OsmDataset | null> {
  const res = await fetch('/data/osm-exploratory.json')
  if (!res.ok) return null

  const raw = (await res.json()) as RawOverpass
  const ways: OsmWay[] = []

  for (const el of raw.elements ?? []) {
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue
    const cls = asHighwayClass(el.tags?.highway)
    if (!cls) continue
    ways.push({
      id: el.id,
      cls,
      latlngs: el.geometry.map((g) => [g.lat, g.lon] as [number, number]),
      tags: el.tags ?? {},
    })
  }

  return {
    ways,
    osmBase: raw.osm3s?.timestamp_osm_base ?? null,
    generator: raw.generator ?? null,
  }
}

interface RawDemo {
  features?: {
    properties?: { name?: string; note?: string }
    geometry?: { coordinates?: [number, number][] }
  }[]
}

/** Carga el conjunto sintetico, siempre etiquetado DEMO_DATA. */
export async function loadDemoDataset(): Promise<DemoFeature[]> {
  const res = await fetch('/data/demo-data.json')
  if (!res.ok) return []

  const raw = (await res.json()) as RawDemo
  const out: DemoFeature[] = []

  for (const f of raw.features ?? []) {
    const coords = f.geometry?.coordinates
    if (!coords || coords.length < 2) continue
    out.push({
      name: f.properties?.name ?? 'Tramo sintetico',
      note: f.properties?.note ?? 'Geometria inventada.',
      latlngs: coords.map((c) => [c[1], c[0]] as [number, number]),
    })
  }

  return out
}

/**
 * Area de consulta de la adquisicion exploratoria (S,W,N,E).
 *
 * NO es un limite oficial, NO delimita el corregimiento y NO cubre
 * necesariamente las ocho veredas candidatas. Es solo el rectangulo con el
 * que se consulto Overpass.
 */
export const EXPLORATORY_AOI = {
  south: 6.15,
  west: -75.75,
  north: 6.3,
  east: -75.55,
} as const

export const EXPLORATORY_AOI_BOUNDS: [[number, number], [number, number]] = [
  [EXPLORATORY_AOI.south, EXPLORATORY_AOI.west],
  [EXPLORATORY_AOI.north, EXPLORATORY_AOI.east],
]

/** Etiquetas que se muestran en el popup, con su estado de dato ausente. */
export const SHOWN_TAGS = [
  'highway',
  'name',
  'surface',
  'tracktype',
  'smoothness',
  'access',
  'foot',
  'vehicle',
  'motor_vehicle',
  'bridge',
  'tunnel',
  'layer',
  'ford',
  'width',
] as const

export type EquipmentCategory = 'education' | 'health' | 'bridge' | 'ford'

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'education',
  'health',
  'bridge',
  'ford',
]

export const EQUIPMENTS_BBOX = {
  south: 6.15,
  west: -75.72,
  north: 6.3,
  east: -75.58,
} as const

export interface EquipmentFeature {
  key: string
  osmType: 'node' | 'way' | 'relation'
  id: number
  categories: EquipmentCategory[]
  subtype: string
  lat: number
  lon: number
  geometry?: [number, number][]
  tags: Record<string, string>
}

export interface EquipmentDataset {
  items: EquipmentFeature[]
  osmBase: string | null
  acquiredAtUtc: string | null
  educationBbox: { south: number; west: number; north: number; east: number } | null
  educationOsmBase: string | null
  educationAcquiredAtUtc: string | null
  integrityStatus: string
  categoryCounts: Record<EquipmentCategory, number>
  duplicatesRemoved: number
  missingGeometryCount: number
  bbox: { south: number; west: number; north: number; east: number }
}

export const DEFAULT_EQUIPMENT_VISIBILITY: Record<EquipmentCategory, boolean> = {
  education: true,
  health: true,
  bridge: false,
  ford: true,
}

interface RawEquipmentPayload {
  osmBase?: string | null
  acquiredAtUtc?: string | null
  educationBbox?: { south: number; west: number; north: number; east: number } | null
  educationOsmBase?: string | null
  educationAcquiredAtUtc?: string | null
  integrityStatus?: string
  duplicatesRemoved?: number
  missingGeometryKeys?: string[]
  bbox?: { south: number; west: number; north: number; east: number }
  items?: EquipmentFeature[]
}

/**
 * Carga el paquete normalizado de equipamientos, puentes y vados OSM (F3B).
 * Devuelve null si el paquete no está disponible: no se inventan registros.
 */
export async function loadEquipmentDataset(): Promise<EquipmentDataset | null> {
  const res = await fetch('/data/sap-equipments.json')
  if (!res.ok) return null

  const raw = (await res.json()) as RawEquipmentPayload
  const items = Array.isArray(raw.items) ? raw.items : []
  const categoryCounts: Record<EquipmentCategory, number> = {
    education: 0,
    health: 0,
    bridge: 0,
    ford: 0,
  }

  for (const item of items) {
    for (const cat of item.categories ?? []) {
      if (cat in categoryCounts) {
        categoryCounts[cat] += 1
      }
    }
  }

  return {
    items,
    osmBase: raw.osmBase ?? null,
    acquiredAtUtc: raw.acquiredAtUtc ?? null,
    educationBbox: raw.educationBbox ?? null,
    educationOsmBase: raw.educationOsmBase ?? null,
    educationAcquiredAtUtc: raw.educationAcquiredAtUtc ?? null,
    integrityStatus: raw.integrityStatus ?? 'INTEGRITY_NOT_DEMONSTRATED',
    categoryCounts,
    duplicatesRemoved: raw.duplicatesRemoved ?? 0,
    missingGeometryCount: Array.isArray(raw.missingGeometryKeys)
      ? raw.missingGeometryKeys.length
      : 0,
    bbox: raw.bbox ?? { ...EQUIPMENTS_BBOX },
  }
}

/* ---------- capas territoriales locales (solo lectura local, no redistribuidas) ---------- */

export type TerritorialLayerId =
  | 'municipalities'
  | 'barrios'
  | 'veredas'
  | 'comunas'
  | 'corregimientos'
  | 'hydrography'
  | 'localRoads'

export type EducationZone = 'rural' | 'urban' | 'unclassified'

export const EDUCATION_ZONES: EducationZone[] = ['rural', 'urban', 'unclassified']

export interface EducationClassificationRecord {
  zone: EducationZone
  withinMedellin?: boolean
  reason: string
  geomMode: 'point' | 'polygon' | 'line'
  unitCode: string | null
  unitName: string | null
  unitType: string | null
  comunaCode: string | null
  comunaName: string | null
  boundaryCrossed: boolean
  matchedUnits?: string[]
}

export interface EducationClassificationDataset {
  totalEducation: number
  counts: Record<EducationZone, number>
  medellinCounts?: {
    total: number
    rural: number
    urban: number
    unclassified: number
  }
  outsideMedellinCount?: number
  missingGeometryCount?: number
  reasonCounts: Record<string, number>
  sanAntonioDePradoCounts: Record<EducationZone, number>
  records: Record<string, EducationClassificationRecord>
}

export interface GeoJsonFeatureCollection<P = Record<string, unknown>> {
  type: 'FeatureCollection'
  meta?: Record<string, unknown>
  features: Array<{
    type: 'Feature'
    properties: P
    geometry: GeoJSON.Geometry
  }>
}

export interface TerritorialBundle {
  municipalities: GeoJsonFeatureCollection | null
  comunasCorregimientos: GeoJsonFeatureCollection | null
  barriosVeredas: GeoJsonFeatureCollection | null
  hydrography: GeoJsonFeatureCollection | null
  localRoads: GeoJsonFeatureCollection | null
  educationClassification: EducationClassificationDataset | null
}

async function fetchJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export async function loadTerritorialBundle(): Promise<TerritorialBundle> {
  const [
    municipalities,
    comunasCorregimientos,
    barriosVeredas,
    hydrography,
    localRoads,
    educationClassification,
  ] = await Promise.all([
    fetchJsonOrNull<GeoJsonFeatureCollection>('/data/territorial/antioquia-mpios.json'),
    fetchJsonOrNull<GeoJsonFeatureCollection>(
      '/data/territorial/comunas-corregimientos.json',
    ),
    fetchJsonOrNull<GeoJsonFeatureCollection>('/data/territorial/barrios-veredas.json'),
    fetchJsonOrNull<GeoJsonFeatureCollection>('/data/territorial/red-hidrica.json'),
    fetchJsonOrNull<GeoJsonFeatureCollection>('/data/territorial/malla-vial.json'),
    fetchJsonOrNull<EducationClassificationDataset>(
      '/data/territorial/education-classified.json',
    ),
  ])

  return {
    municipalities,
    comunasCorregimientos,
    barriosVeredas,
    hydrography,
    localRoads,
    educationClassification,
  }
}

export const DEFAULT_TERRITORIAL_VISIBILITY: Record<TerritorialLayerId, boolean> = {
  municipalities: false,
  barrios: false,
  veredas: true,
  comunas: false,
  corregimientos: false,
  hydrography: false,
  localRoads: false,
}

export const DEFAULT_EDUCATION_ZONE_VISIBILITY: Record<EducationZone, boolean> = {
  rural: true,
  urban: true,
  unclassified: false,
}
