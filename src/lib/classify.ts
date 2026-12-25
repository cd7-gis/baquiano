/**
 * Clasificacion de vias OSM para la interfaz.
 *
 * IMPORTANTE: `highway=*` describe una clase de infraestructura declarada en OSM.
 * NO describe acceso, seguridad ni transitabilidad. El color de la leyenda
 * identifica la clase, nunca una condicion de seguridad.
 */

export type HighwayClass =
  | 'track'
  | 'path'
  | 'bridleway'
  | 'unclassified'
  | 'footway'
  | 'steps'

export interface ClassStyle {
  label: string
  hint: string
  color: string
  weight: number
  dashArray?: string
  defaultVisible: boolean
}

export const HIGHWAY_ORDER: HighwayClass[] = [
  'track',
  'path',
  'bridleway',
  'unclassified',
  'footway',
  'steps',
]

export const CLASS_STYLES: Record<HighwayClass, ClassStyle> = {
  track: {
    label: 'Pista rural (track)',
    hint: 'Via rural, con frecuencia acceso a predios',
    color: '#92400e',
    weight: 3,
    defaultVisible: true,
  },
  path: {
    label: 'Sendero (path)',
    hint: 'Camino no vehicular',
    color: '#b45309',
    weight: 2.5,
    dashArray: '6 4',
    defaultVisible: true,
  },
  bridleway: {
    label: 'Paso de herradura',
    hint: 'Paso para animales de carga',
    color: '#a16207',
    weight: 2.5,
    dashArray: '2 6',
    defaultVisible: true,
  },
  unclassified: {
    label: 'Via menor (unclassified)',
    hint: 'Via de conexion sin clasificar',
    color: '#d97706',
    weight: 3,
    defaultVisible: true,
  },
  footway: {
    label: 'Camino peatonal (footway)',
    hint: 'Anden o camino peatonal. Domina el tejido urbano',
    color: '#c2410c',
    weight: 2,
    defaultVisible: false,
  },
  steps: {
    label: 'Escaleras (steps)',
    hint: 'Tramo escalonado',
    color: '#be123c',
    weight: 2,
    dashArray: '1 5',
    defaultVisible: false,
  },
}

export function asHighwayClass(value: string | undefined): HighwayClass | null {
  if (!value) return null
  return (HIGHWAY_ORDER as string[]).includes(value)
    ? (value as HighwayClass)
    : null
}

export const DEFAULT_VISIBILITY: Record<HighwayClass, boolean> = HIGHWAY_ORDER.reduce(
  (acc, cls) => {
    acc[cls] = CLASS_STYLES[cls].defaultVisible
    return acc
  },
  {} as Record<HighwayClass, boolean>,
)
