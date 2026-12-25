import { useCallback, useEffect, useState } from 'react'

/**
 * Estado de conectividad y disponibilidad del mapa base.
 *
 * `isOnline` refleja `navigator.onLine`, que solo indica si el sistema cree
 * tener red. NO indica que el servidor de teselas de OSM responda.
 * `baseAvailable` cubre esa segunda pregunta por separado:
 *   null  -> no se ha intentado cargar ninguna tesela
 *   true  -> al menos una tesela cargo
 *   false -> se alcanzo el umbral de errores consecutivos
 */
export interface OnlineStatus {
  isOnline: boolean
  baseAvailable: boolean | null
  tileErrorCount: number
}

export interface UseOnlineStatusResult extends OnlineStatus {
  reportTileLoad: () => void
  reportTileError: () => void
  resetBaseAvailability: () => void
}

/** Errores consecutivos sin una carga exitosa intermedia antes de dar el fondo por caido. */
export const TILE_ERROR_THRESHOLD = 5

export function useOnlineStatus(): UseOnlineStatusResult {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [baseAvailable, setBaseAvailable] = useState<boolean | null>(null)
  const [tileErrorCount, setTileErrorCount] = useState(0)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => {
      setIsOnline(false)
      // Sin red no se puede afirmar nada sobre el servidor de teselas:
      // se vuelve al estado "no intentado", no a "no disponible".
      setBaseAvailable(null)
      setTileErrorCount(0)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // El umbral se evalua fuera del updater para no encadenar efectos secundarios
  // dentro de una funcion de actualizacion de estado.
  useEffect(() => {
    if (tileErrorCount >= TILE_ERROR_THRESHOLD) setBaseAvailable(false)
  }, [tileErrorCount])

  const reportTileLoad = useCallback(() => {
    setTileErrorCount(0)
    setBaseAvailable(true)
  }, [])

  const reportTileError = useCallback(() => {
    setTileErrorCount((prev) => prev + 1)
  }, [])

  const resetBaseAvailability = useCallback(() => {
    setTileErrorCount(0)
    setBaseAvailable(null)
  }, [])

  return {
    isOnline,
    baseAvailable,
    tileErrorCount,
    reportTileLoad,
    reportTileError,
    resetBaseAvailability,
  }
}
