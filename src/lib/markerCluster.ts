/**
 * Agrupación espacial determinista dependiente del zoom para marcadores puntuales.
 *
 * - Transformación exclusivamente visual: nunca modifica, filtra ni elimina
 *   registros del conjunto original.
 * - En zoom detallado (>= 16), todos los elementos se representan de forma
 *   individual con sus popups y atributos originales.
 * - En zoom amplio o intermedio (< 16), los marcadores próximos se agrupan en
 *   celdas deterministas conservando exactamente el conteo total y la composición
 *   por categoría semántica.
 *
 * Usa sintaxis TypeScript borrable compatible con `node --test`.
 */

export type SemanticEquipmentBucket =
  | 'education_rural'
  | 'education_urban'
  | 'education_unclassified'
  | 'health'
  | 'bridge'
  | 'ford'

export interface ClusterablePoint<T = unknown> {
  id: string
  lat: number
  lon: number
  bucket: SemanticEquipmentBucket
  payload: T
}

export interface PointCluster<T = unknown> {
  kind: 'cluster'
  cellKey: string
  lat: number
  lon: number
  count: number
  isMixed: boolean
  dominantBucket: SemanticEquipmentBucket
  composition: Record<SemanticEquipmentBucket, number>
  items: ClusterablePoint<T>[]
}

export interface SinglePoint<T = unknown> {
  kind: 'single'
  item: ClusterablePoint<T>
}

export type ClusteredNode<T = unknown> = PointCluster<T> | SinglePoint<T>

/**
 * Tamaño de celda en grados según el nivel de zoom (D2 multiescala):
 * - zoom <= 11: agrupaciones amplias
 * - zoom 12–14: agrupaciones detalladas con composición
 * - zoom >= 15: marcadores individuales (devuelve 0)
 */
export function getClusterCellSizeDeg(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom >= 15) return 0
  if (zoom >= 12) return 0.0045
  return 0.015
}

function emptyComposition(): Record<SemanticEquipmentBucket, number> {
  return {
    education_rural: 0,
    education_urban: 0,
    education_unclassified: 0,
    health: 0,
    bridge: 0,
    ford: 0,
  }
}

export function clusterPointsByZoom<T>(
  points: ReadonlyArray<ClusterablePoint<T>>,
  zoom: number,
): ClusteredNode<T>[] {
  const cellSize = getClusterCellSizeDeg(zoom)
  if (cellSize <= 0) {
    return points.map((item) => ({ kind: 'single', item }))
  }

  const buckets = new Map<string, ClusterablePoint<T>[]>()

  for (const pt of points) {
    if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) continue
    const cy = Math.floor(pt.lat / cellSize)
    const cx = Math.floor(pt.lon / cellSize)
    const key = `${cy}:${cx}`
    const list = buckets.get(key)
    if (list) {
      list.push(pt)
    } else {
      buckets.set(key, [pt])
    }
  }

  const result: ClusteredNode<T>[] = []
  const sortedKeys = [...buckets.keys()].sort()

  for (const key of sortedKeys) {
    const group = buckets.get(key)!
    if (group.length === 1) {
      result.push({ kind: 'single', item: group[0] })
      continue
    }

    let sumLat = 0
    let sumLon = 0
    const comp = emptyComposition()
    for (const item of group) {
      sumLat += item.lat
      sumLon += item.lon
      comp[item.bucket] += 1
    }

    let dominantBucket: SemanticEquipmentBucket = group[0].bucket
    let maxCount = -1
    for (const b of [
      'education_rural',
      'education_urban',
      'education_unclassified',
      'health',
      'bridge',
      'ford',
    ] as const) {
      if (comp[b] > maxCount) {
        maxCount = comp[b]
        dominantBucket = b
      }
    }

    const activeBuckets = (Object.values(comp) as number[]).filter((n) => n > 0).length
    result.push({
      kind: 'cluster',
      cellKey: key,
      lat: sumLat / group.length,
      lon: sumLon / group.length,
      count: group.length,
      isMixed: activeBuckets > 1,
      dominantBucket,
      composition: comp,
      items: group,
    })
  }

  return result
}
