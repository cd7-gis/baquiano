import {
  isValidUuid,
  validateStoredCommunityReport,
  type CommunityReport,
} from '../domain/communityReport'

/**
 * Persistencia local de reportes comunitarios mediante IndexedDB.
 *
 * Requisitos de integridad:
 * - Base de datos: `baquiano` (versión 1)
 * - Object store: `community_reports` (`keyPath: 'id'`)
 * - Alta exclusivamente con `add`, nunca con `put` (no sobrescribe duplicados).
 * - Las mutaciones se confirman únicamente en `transaction.oncomplete`.
 * - Sin respaldo ni simulación en `localStorage`.
 */

export const DB_NAME = 'baquiano'
export const STORE_NAME = 'community_reports'
export const DB_VERSION = 1

export type ReportStoreErrorCode =
  | 'UNAVAILABLE'
  | 'OPEN_ERROR'
  | 'BLOCKED'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_ID'
  | 'WRITE_ERROR'
  | 'READ_ERROR'
  | 'DELETE_ERROR'
  | 'SYNC_ERROR'

export class ReportStoreError extends Error {
  readonly code: ReportStoreErrorCode

  constructor(code: ReportStoreErrorCode, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'ReportStoreError'
    this.code = code
  }
}

let dbPromise: Promise<IDBDatabase> | null = null
let activeDb: IDBDatabase | null = null

function resetConnection(expected?: IDBDatabase): void {
  if (!expected || activeDb === expected) {
    activeDb = null
    dbPromise = null
  }
}

function getIndexedDB(): IDBFactory {
  if (typeof globalThis.indexedDB === 'undefined' || !globalThis.indexedDB) {
    throw new ReportStoreError(
      'UNAVAILABLE',
      'IndexedDB no está disponible en este navegador.',
    )
  }
  return globalThis.indexedDB
}

function openDatabase(): Promise<IDBDatabase> {
  if (activeDb) {
    return Promise.resolve(activeDb)
  }
  if (dbPromise) {
    return dbPromise
  }

  let factory: IDBFactory
  try {
    factory = getIndexedDB()
  } catch (err) {
    return Promise.reject(err)
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false

    const fail = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      resetConnection()
      reject(error)
    }

    let request: IDBOpenDBRequest
    try {
      request = factory.open(DB_NAME, DB_VERSION)
    } catch (err) {
      fail(
        new ReportStoreError(
          'OPEN_ERROR',
          'No se pudo abrir la base de datos local.',
          err,
        ),
      )
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }

    request.onblocked = () => {
      fail(
        new ReportStoreError(
          'BLOCKED',
          'La actualización de la base de datos local está bloqueada por otra pestaña.',
        ),
      )
    }

    request.onerror = () => {
      fail(
        new ReportStoreError(
          'OPEN_ERROR',
          'Error al abrir el almacenamiento local de reportes.',
          request.error,
        ),
      )
    }

    request.onsuccess = () => {
      const db = request.result

      db.onversionchange = () => {
        db.close()
        resetConnection(db)
      }

      db.onclose = () => {
        resetConnection(db)
      }

      if (settled) {
        db.close()
        return
      }

      settled = true
      activeDb = db
      resolve(db)
    }
  })

  return dbPromise
}

function sortByNewest(reports: CommunityReport[]): CommunityReport[] {
  return [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * Crea un reporte nuevo en IndexedDB usando `add`.
 * La promesa resuelve únicamente cuando `transaction.oncomplete` dispara.
 */
export async function createReport(
  report: CommunityReport,
): Promise<CommunityReport> {
  const validated = validateStoredCommunityReport(report)
  if (!validated.ok) {
    throw new ReportStoreError('VALIDATION_ERROR', validated.errors.join(' '))
  }

  const db = await openDatabase()

  return new Promise<CommunityReport>((resolve, reject) => {
    let requestError: DOMException | null = null
    let settled = false

    const rejectOnce = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      reject(error)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readwrite')
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'WRITE_ERROR',
          'No se pudo iniciar la transacción de escritura local.',
          err,
        ),
      )
      return
    }

    let req: IDBRequest<IDBValidKey>
    try {
      const store = tx.objectStore(STORE_NAME)
      req = store.add(validated.value)
    } catch (err) {
      try {
        tx.abort()
      } catch {
        // La transacción puede ya haber finalizado.
      }
      rejectOnce(
        new ReportStoreError(
          'WRITE_ERROR',
          'No se pudo registrar el reporte en la base de datos local.',
          err,
        ),
      )
      return
    }

    req.onerror = () => {
      requestError = req.error
    }

    tx.oncomplete = () => {
      if (settled) return
      settled = true
      resolve(validated.value)
    }

    tx.onabort = () => {
      const err = requestError ?? tx.error
      if (err?.name === 'ConstraintError') {
        rejectOnce(
          new ReportStoreError(
            'DUPLICATE_ID',
            'Ya existe un reporte con este identificador. No se sobrescribió.',
            err,
          ),
        )
        return
      }
      rejectOnce(
        new ReportStoreError(
          'WRITE_ERROR',
          'La escritura local se canceló antes de confirmarse.',
          err,
        ),
      )
    }

    tx.onerror = () => {
      const err = requestError ?? tx.error
      if (err?.name === 'ConstraintError') {
        rejectOnce(
          new ReportStoreError(
            'DUPLICATE_ID',
            'Ya existe un reporte con este identificador. No se sobrescribió.',
            err,
          ),
        )
        return
      }
      rejectOnce(
        new ReportStoreError(
          'WRITE_ERROR',
          'Error al guardar el reporte en este dispositivo.',
          err,
        ),
      )
    }
  })
}

export async function getAllReports(): Promise<CommunityReport[]> {
  const db = await openDatabase()

  return new Promise<CommunityReport[]>((resolve, reject) => {
    let rawRecords: unknown[] = []
    let settled = false

    const rejectOnce = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      reject(error)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readonly')
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'No se pudo iniciar la lectura local de reportes.',
          err,
        ),
      )
      return
    }

    let req: IDBRequest<unknown[]>
    try {
      req = tx.objectStore(STORE_NAME).getAll()
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'No se pudieron leer los reportes guardados.',
          err,
        ),
      )
      return
    }

    req.onsuccess = () => {
      rawRecords = Array.isArray(req.result) ? req.result : []
    }

    req.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'Error al consultar los reportes guardados en este dispositivo.',
          req.error,
        ),
      )
    }

    tx.oncomplete = () => {
      if (settled) return
      const valid: CommunityReport[] = []
      for (const item of rawRecords) {
        const parsed = validateStoredCommunityReport(item)
        if (parsed.ok) {
          valid.push(parsed.value)
        }
      }
      settled = true
      resolve(sortByNewest(valid))
    }

    tx.onabort = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'La lectura de reportes locales fue cancelada.',
          tx.error,
        ),
      )
    }

    tx.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'Error en la transacción de lectura de reportes locales.',
          tx.error,
        ),
      )
    }
  })
}

export async function getReportById(id: string): Promise<CommunityReport | null> {
  if (!isValidUuid(id)) {
    throw new ReportStoreError(
      'VALIDATION_ERROR',
      'El identificador consultado no es un UUID válido.',
    )
  }

  const db = await openDatabase()

  return new Promise<CommunityReport | null>((resolve, reject) => {
    let rawRecord: unknown = undefined
    let settled = false

    const rejectOnce = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      reject(error)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readonly')
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'No se pudo iniciar la consulta del reporte local.',
          err,
        ),
      )
      return
    }

    let req: IDBRequest<unknown>
    try {
      req = tx.objectStore(STORE_NAME).get(id)
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'No se pudo consultar el reporte por identificador.',
          err,
        ),
      )
      return
    }

    req.onsuccess = () => {
      rawRecord = req.result
    }

    req.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'Error al leer el reporte solicitado.',
          req.error,
        ),
      )
    }

    tx.oncomplete = () => {
      if (settled) return
      settled = true
      if (rawRecord === undefined) {
        resolve(null)
        return
      }
      const parsed = validateStoredCommunityReport(rawRecord)
      if (!parsed.ok) {
        reject(
          new ReportStoreError('VALIDATION_ERROR', parsed.errors.join(' ')),
        )
        return
      }
      resolve(parsed.value)
    }

    tx.onabort = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'La consulta del reporte local fue cancelada.',
          tx.error,
        ),
      )
    }

    tx.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'Error en la transacción de consulta del reporte.',
          tx.error,
        ),
      )
    }
  })
}

/**
 * Marca un reporte como `SYNCED` después de una confirmación válida del backend.
 *
 * Garantías:
 * - Lee y valida el registro existente antes de escribir.
 * - Solo cambia `syncStatus`; identidad, coordenadas, fecha y procedencia se
 *   conservan exactamente.
 * - Es idempotente: si ya estaba sincronizado no reescribe ni falla.
 * - La promesa resuelve únicamente en `transaction.oncomplete`.
 * - No crea registros: un UUID inexistente produce `SYNC_ERROR`.
 */
export async function markReportSynced(id: string): Promise<CommunityReport> {
  if (!isValidUuid(id)) {
    throw new ReportStoreError(
      'VALIDATION_ERROR',
      'El identificador a sincronizar no es un UUID válido.',
    )
  }

  const db = await openDatabase()

  return new Promise<CommunityReport>((resolve, reject) => {
    let settled = false
    let outcome: CommunityReport | null = null
    let failure: ReportStoreError | null = null

    const rejectOnce = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      reject(error)
    }

    const abortQuietly = (tx: IDBTransaction) => {
      try {
        tx.abort()
      } catch {
        // La transacción puede ya haber finalizado.
      }
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readwrite')
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'SYNC_ERROR',
          'No se pudo iniciar la actualización del estado de sincronización.',
          err,
        ),
      )
      return
    }

    const store = tx.objectStore(STORE_NAME)
    let req: IDBRequest<unknown>
    try {
      req = store.get(id)
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'READ_ERROR',
          'No se pudo consultar el reporte a sincronizar.',
          err,
        ),
      )
      abortQuietly(tx)
      return
    }

    req.onsuccess = () => {
      if (req.result === undefined) {
        failure = new ReportStoreError(
          'SYNC_ERROR',
          'El reporte a sincronizar ya no existe en este dispositivo.',
        )
        abortQuietly(tx)
        return
      }

      const parsed = validateStoredCommunityReport(req.result)
      if (!parsed.ok) {
        failure = new ReportStoreError('VALIDATION_ERROR', parsed.errors.join(' '))
        abortQuietly(tx)
        return
      }

      if (parsed.value.syncStatus === 'SYNCED') {
        outcome = parsed.value
        return
      }

      const next: CommunityReport = { ...parsed.value, syncStatus: 'SYNCED' }
      try {
        store.put(next)
      } catch (err) {
        failure = new ReportStoreError(
          'SYNC_ERROR',
          'No se pudo guardar el estado de sincronización.',
          err,
        )
        abortQuietly(tx)
        return
      }
      outcome = next
    }

    req.onerror = () => {
      failure = new ReportStoreError(
        'READ_ERROR',
        'Error al leer el reporte a sincronizar.',
        req.error,
      )
    }

    tx.oncomplete = () => {
      if (settled) return
      if (!outcome) {
        rejectOnce(
          new ReportStoreError(
            'SYNC_ERROR',
            'No se confirmó el nuevo estado de sincronización.',
          ),
        )
        return
      }
      settled = true
      resolve(outcome)
    }

    tx.onabort = () => {
      rejectOnce(
        failure ??
          new ReportStoreError(
            'SYNC_ERROR',
            'La actualización del estado de sincronización se canceló.',
            tx.error,
          ),
      )
    }

    tx.onerror = () => {
      rejectOnce(
        failure ??
          new ReportStoreError(
            'SYNC_ERROR',
            'Error al actualizar el estado de sincronización.',
            tx.error,
          ),
      )
    }
  })
}

/**
 * Inserta un reporte recuperado del servidor sin sobrescribir nada.
 *
 * Usa `add`, por lo que un UUID ya presente (pendiente o sincronizado) se
 * conserva tal como está y la operación devuelve `false`.
 */
export async function saveRemoteReport(report: CommunityReport): Promise<boolean> {
  const validated = validateStoredCommunityReport(report)
  if (!validated.ok) {
    throw new ReportStoreError('VALIDATION_ERROR', validated.errors.join(' '))
  }
  if (validated.value.syncStatus !== 'SYNCED') {
    throw new ReportStoreError(
      'VALIDATION_ERROR',
      'Un reporte recuperado del servidor debe estar confirmado como sincronizado.',
    )
  }

  try {
    await createReport(validated.value)
    return true
  } catch (err) {
    if (err instanceof ReportStoreError && err.code === 'DUPLICATE_ID') {
      return false
    }
    throw err
  }
}

export async function deleteReport(id: string): Promise<void> {
  if (!isValidUuid(id)) {
    throw new ReportStoreError(
      'VALIDATION_ERROR',
      'El identificador a eliminar no es un UUID válido.',
    )
  }

  const db = await openDatabase()

  return new Promise<void>((resolve, reject) => {
    let settled = false

    const rejectOnce = (error: ReportStoreError) => {
      if (settled) return
      settled = true
      reject(error)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readwrite')
    } catch (err) {
      rejectOnce(
        new ReportStoreError(
          'DELETE_ERROR',
          'No se pudo iniciar la eliminación local.',
          err,
        ),
      )
      return
    }

    let req: IDBRequest<undefined>
    try {
      req = tx.objectStore(STORE_NAME).delete(id)
    } catch (err) {
      try {
        tx.abort()
      } catch {
        // La transacción puede ya haber finalizado.
      }
      rejectOnce(
        new ReportStoreError(
          'DELETE_ERROR',
          'No se pudo eliminar el reporte del almacenamiento local.',
          err,
        ),
      )
      return
    }

    req.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'DELETE_ERROR',
          'Error al eliminar el reporte en este dispositivo.',
          req.error,
        ),
      )
    }

    tx.oncomplete = () => {
      if (settled) return
      settled = true
      resolve()
    }

    tx.onabort = () => {
      rejectOnce(
        new ReportStoreError(
          'DELETE_ERROR',
          'La eliminación local se canceló antes de confirmarse.',
          tx.error,
        ),
      )
    }

    tx.onerror = () => {
      rejectOnce(
        new ReportStoreError(
          'DELETE_ERROR',
          'Error en la transacción de eliminación local.',
          tx.error,
        ),
      )
    }
  })
}

export function closeReportStore(): void {
  if (activeDb) {
    activeDb.close()
  }
  resetConnection()
}
