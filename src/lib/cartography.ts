/**
 * Módulo centralizado de simbología territorial y temática de BAQUIANO.
 *
 * Única fuente de verdad para familias cromáticas, pesos, patrones de trazo,
 * rellenos, iconos semánticos y reglas geométricas compartidas entre
 * `MapView.tsx`, `Legend.tsx`, `classify.ts`, `App.tsx` y `tests/cartography.test.js`.
 *
 * Familias semánticas:
 * - Nivel 1 (Contexto administrativo y áreas técnicas): familia neutra gris.
 * - Nivel 2 (Redes): Hidrografía = única familia azul; Caminos OSM = familia terrosa;
 *   Malla vial local = ámbar fino diferenciable.
 * - Nivel 3 (Elementos de interés): Equipamientos y reportes con colores y formas propios.
 *
 * Usa sintaxis TypeScript borrable para ejecución directa con `node --test`.
 */

export type TerritorialLayerType =
  | 'municipalities'
  | 'comunas'
  | 'corregimientos'
  | 'barrios'
  | 'veredas'
  | 'hydrography'
  | 'localRoads'

export type GeometryType =
  | 'Polygon'
  | 'MultiPolygon'
  | 'LineString'
  | 'MultiLineString'
  | 'Point'
  | 'MultiPoint'
  | 'GeometryCollection'

export interface VectorPathStyle {
  color: string
  weight: number
  opacity: number
  fill: boolean
  fillColor?: string
  fillOpacity: number
  dashArray?: string
}

export interface PointStyle {
  color: string
  fillColor: string
  fillOpacity: number
  radius: number
  weight: number
}

export type CartographyDecision =
  | {
      renderMode: 'path'
      category: string
      style: VectorPathStyle
    }
  | {
      renderMode: 'point'
      category: string
      pointStyle: PointStyle
    }
  | {
      renderMode: 'omit'
      reason:
        | 'UNKNOWN_LAYER_TYPE'
        | 'UNKNOWN_OR_MISSING_GEOMETRY'
        | 'UNSUPPORTED_GEOMETRY_FOR_LAYER'
        | 'UNCLASSIFIED_HYDROGRAPHY_POLYGON'
    }

/**
 * Familia terrosa exclusiva para caminos OSM (sin azules ni verdes).
 */
export const OSM_HIGHWAY_COLORS = {
  track: '#92400e',
  path: '#b45309',
  bridleway: '#a16207',
  unclassified: '#d97706',
  footway: '#c2410c',
  steps: '#be123c',
} as const

/**
 * Paleta semántica de equipamientos y reportes (sin reutilizar azul hidrográfico).
 */
export const EQUIPMENT_PALETTE = {
  educationRural: {
    fill: '#059669',
    border: '#ecfdf5',
    text: '#ffffff',
  },
  educationUrban: {
    fill: '#4f46e5',
    border: '#eef2ff',
    text: '#ffffff',
  },
  educationUnclassified: {
    fill: '#64748b',
    border: '#e2e8f0',
    text: '#ffffff',
  },
  health: {
    fill: '#db2777',
    border: '#fdf2f8',
    text: '#ffffff',
  },
  bridge: {
    fill: '#7c3aed',
    border: '#f5f3ff',
    text: '#ffffff',
  },
  ford: {
    fill: '#0d9488',
    border: '#f0fdfa',
    text: '#ffffff',
  },
  communityReport: {
    fill: '#f97316',
    border: '#fff7ed',
    text: '#ffffff',
  },
} as const

/**
 * Estilos de áreas técnicas provisionales (neutros, nunca turquesa ni oficial).
 */
export const TECHNICAL_AREA_STYLES = {
  exploratoryAoi: {
    color: '#64748b',
    weight: 1,
    opacity: 0.7,
    fill: false,
    fillOpacity: 0,
    dashArray: '8 6',
  },
  elSaladoPilot: {
    color: '#cbd5e1',
    weight: 2,
    opacity: 0.85,
    fill: true,
    fillColor: '#cbd5e1',
    fillOpacity: 0.03,
    dashArray: '10 5 2 5',
  },
} as const

export const CARTOGRAPHY_STYLES = {
  // Nivel 1 — Límites administrativos (familia neutra gris)
  municipality: {
    color: '#64748b',
    weight: 2,
    opacity: 0.85,
    fill: true,
    fillColor: '#64748b',
    fillOpacity: 0.05,
  },
  comuna: {
    color: '#475569',
    weight: 1.5,
    opacity: 0.85,
    fill: false,
    fillOpacity: 0,
    dashArray: '5 5',
  },
  corregimiento: {
    color: '#475569',
    weight: 1.5,
    opacity: 0.9,
    fill: false,
    fillOpacity: 0,
    dashArray: '10 4 2 4',
  },
  barrio: {
    color: '#94a3b8',
    weight: 1,
    opacity: 0.7,
    fill: false,
    fillOpacity: 0,
    dashArray: '2 4',
  },
  vereda: {
    color: '#94a3b8',
    weight: 1,
    opacity: 0.8,
    fill: false,
    fillOpacity: 0,
    dashArray: '4 4',
  },
  barrioVeredaSpecial: {
    color: '#94a3b8',
    weight: 1,
    opacity: 0.55,
    fill: false,
    fillOpacity: 0,
    dashArray: '1 4',
  },

  // Nivel 2 — Hidrografía (única familia azul)
  hydrographyPrimary: {
    color: '#0369a1',
    weight: 3,
    opacity: 0.92,
    fill: false,
    fillOpacity: 0,
  },
  hydrographySecondary: {
    color: '#0284c7',
    weight: 1.5,
    opacity: 0.85,
    fill: false,
    fillOpacity: 0,
  },
  hydrographyUnclassifiedLine: {
    color: '#0284c7',
    weight: 1.5,
    opacity: 0.8,
    fill: false,
    fillOpacity: 0,
  },
  hydrographyWaterBodyPolygon: {
    color: '#0369a1',
    weight: 1,
    opacity: 0.85,
    fill: true,
    fillColor: '#38bdf8',
    fillOpacity: 0.22,
  },

  // Nivel 2 — Malla vial local (ámbar fino, separada de OSM)
  localRoadExisting: {
    color: '#f59e0b',
    weight: 1,
    opacity: 0.85,
    fill: false,
    fillOpacity: 0,
  },
  localRoadExpansion: {
    color: '#f59e0b',
    weight: 1,
    opacity: 0.85,
    fill: false,
    fillOpacity: 0,
    dashArray: '2 3',
  },
  localRoadProjected: {
    color: '#f59e0b',
    weight: 1,
    opacity: 0.75,
    fill: false,
    fillOpacity: 0,
    dashArray: '6 4',
  },

  defaultPoint: {
    color: '#e2e8f0',
    fillColor: '#64748b',
    fillOpacity: 0.85,
    radius: 5,
    weight: 1.5,
  },
} as const

const POLYGON_TYPES = new Set<string>(['Polygon', 'MultiPolygon'])
const LINE_TYPES = new Set<string>(['LineString', 'MultiLineString'])
const POINT_TYPES = new Set<string>(['Point', 'MultiPoint'])

export function isPolygonGeometry(geometryType: unknown): boolean {
  return typeof geometryType === 'string' && POLYGON_TYPES.has(geometryType)
}

export function isLineGeometry(geometryType: unknown): boolean {
  return typeof geometryType === 'string' && LINE_TYPES.has(geometryType)
}

export function isPointGeometry(geometryType: unknown): boolean {
  return typeof geometryType === 'string' && POINT_TYPES.has(geometryType)
}

function isConfirmedWaterBody(props: Record<string, unknown>): boolean {
  return (
    props.waterBody === true ||
    props.natural === 'water' ||
    props.kind === 'water_body'
  )
}

/**
 * Resuelve la simbología cartográfica explícita para una entidad territorial
 * según tipo de capa, tipo geométrico y atributos reales.
 */
export function getTerritorialStyle(
  layerType: unknown,
  geometryType: unknown,
  properties?: Record<string, unknown> | null,
): CartographyDecision {
  const props = properties ?? {}

  if (
    layerType !== 'municipalities' &&
    layerType !== 'comunas' &&
    layerType !== 'corregimientos' &&
    layerType !== 'barrios' &&
    layerType !== 'veredas' &&
    layerType !== 'hydrography' &&
    layerType !== 'localRoads'
  ) {
    return { renderMode: 'omit', reason: 'UNKNOWN_LAYER_TYPE' }
  }

  if (
    !isPolygonGeometry(geometryType) &&
    !isLineGeometry(geometryType) &&
    !isPointGeometry(geometryType)
  ) {
    return { renderMode: 'omit', reason: 'UNKNOWN_OR_MISSING_GEOMETRY' }
  }

  if (isPointGeometry(geometryType)) {
    return {
      renderMode: 'point',
      category: `${layerType}_point`,
      pointStyle: { ...CARTOGRAPHY_STYLES.defaultPoint },
    }
  }

  switch (layerType) {
    case 'municipalities': {
      if (!isPolygonGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      return {
        renderMode: 'path',
        category: props.isMedellin ? 'municipality_medellin' : 'municipality',
        style: { ...CARTOGRAPHY_STYLES.municipality },
      }
    }

    case 'comunas': {
      if (!isPolygonGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      return {
        renderMode: 'path',
        category: 'comunas',
        style: { ...CARTOGRAPHY_STYLES.comuna },
      }
    }

    case 'corregimientos': {
      if (!isPolygonGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      return {
        renderMode: 'path',
        category: 'corregimientos',
        style: { ...CARTOGRAPHY_STYLES.corregimiento },
      }
    }

    case 'barrios': {
      if (!isPolygonGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      const unitType = props.unitType
      if (unitType === 'barrio') {
        return {
          renderMode: 'path',
          category: 'barrio',
          style: { ...CARTOGRAPHY_STYLES.barrio },
        }
      }
      if (
        unitType === 'institutional' ||
        unitType === 'expansion_area' ||
        unitType === 'unnamed'
      ) {
        return {
          renderMode: 'path',
          category: `barrio_${unitType}`,
          style: { ...CARTOGRAPHY_STYLES.barrioVeredaSpecial },
        }
      }
      return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
    }

    case 'veredas': {
      if (!isPolygonGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      const unitType = props.unitType
      if (unitType === 'vereda') {
        return {
          renderMode: 'path',
          category: 'vereda',
          style: { ...CARTOGRAPHY_STYLES.vereda },
        }
      }
      if (
        unitType === 'urban_header' ||
        unitType === 'expansion_area' ||
        unitType === 'unnamed'
      ) {
        return {
          renderMode: 'path',
          category: `vereda_${unitType}`,
          style: { ...CARTOGRAPHY_STYLES.barrioVeredaSpecial },
        }
      }
      return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
    }

    case 'hydrography': {
      if (isLineGeometry(geometryType)) {
        const hier = props.hierarchy
        const hierLabel = props.hierarchyLabel
        if (
          hier === 'primary' ||
          hierLabel === 'Drenajes y corredores principales'
        ) {
          return {
            renderMode: 'path',
            category: 'hydrography_primary',
            style: { ...CARTOGRAPHY_STYLES.hydrographyPrimary },
          }
        }
        if (
          hier === 'secondary' ||
          hierLabel === 'Drenajes y corredores secundarios'
        ) {
          return {
            renderMode: 'path',
            category: 'hydrography_secondary',
            style: { ...CARTOGRAPHY_STYLES.hydrographySecondary },
          }
        }
        return {
          renderMode: 'path',
          category: 'hydrography_unclassified_line',
          style: { ...CARTOGRAPHY_STYLES.hydrographyUnclassifiedLine },
        }
      }

      if (isPolygonGeometry(geometryType)) {
        if (isConfirmedWaterBody(props)) {
          return {
            renderMode: 'path',
            category: 'hydrography_water_body',
            style: { ...CARTOGRAPHY_STYLES.hydrographyWaterBodyPolygon },
          }
        }
        return {
          renderMode: 'omit',
          reason: 'UNCLASSIFIED_HYDROGRAPHY_POLYGON',
        }
      }

      return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
    }

    case 'localRoads': {
      if (!isLineGeometry(geometryType)) {
        return { renderMode: 'omit', reason: 'UNSUPPORTED_GEOMETRY_FOR_LAYER' }
      }
      const status = props.status
      if (status === 'Proyectado') {
        return {
          renderMode: 'path',
          category: 'local_road_projected',
          style: { ...CARTOGRAPHY_STYLES.localRoadProjected },
        }
      }
      if (status === 'Ampliación') {
        return {
          renderMode: 'path',
          category: 'local_road_expansion',
          style: { ...CARTOGRAPHY_STYLES.localRoadExpansion },
        }
      }
      return {
        renderMode: 'path',
        category: 'local_road_existing',
        style: { ...CARTOGRAPHY_STYLES.localRoadExisting },
      }
    }
  }
}

export interface ExcludedHydrographySummary {
  excludedCount: number
  observedAttributes: string[]
}

/**
 * Audita cuántas entidades poligonales de red hídrica quedan excluidas
 * por carecer de clasificación verificada de cuerpo de agua.
 */
export function summarizeExcludedHydrography(
  features: ReadonlyArray<{
    geometry?: { type?: string } | null
    properties?: Record<string, unknown> | null
  }>,
): ExcludedHydrographySummary {
  let excludedCount = 0
  const attrKeys = new Set<string>()

  for (const feat of features) {
    const geomType = feat?.geometry?.type
    const decision = getTerritorialStyle('hydrography', geomType, feat?.properties)
    if (
      decision.renderMode === 'omit' &&
      decision.reason === 'UNCLASSIFIED_HYDROGRAPHY_POLYGON'
    ) {
      excludedCount += 1
      for (const k of Object.keys(feat?.properties ?? {})) {
        attrKeys.add(k)
      }
    }
  }

  return {
    excludedCount,
    observedAttributes: [...attrKeys].sort(),
  }
}
