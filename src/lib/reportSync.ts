/**
 * Núcleo de sincronización comunitaria (F6).
 *
 * Este módulo es deliberadamente puro: no toca IndexedDB, `fetch`, React ni el
 * DOM. Toda la lógica de contrato, confirmación, conflicto, reintento y fusión
 * vive aquí para poder probarla con `node --test` y para que el transporte HTTP
 * sea sustituible.
 *
 * Reglas invariantes:
 * - Un reporte solo pasa a `SYNCED` con una confirmación válida del backend.
 * - `SYNCED` nunca implica verificación en terreno: `verificationStatus`
 *   permanece en `UNVERIFIED`.
 * - Un fallo de red, un error del servidor o un cuerpo inesperado conservan el
 *   reporte pendiente en el dispositivo.
 * - Un registro remoto nunca sobrescribe un registro local existente.
 *
 * Usa exclusivamente sintaxis TypeScript borrable (compatible con `node --test`).
 */

import {
  SCHEMA_VERSION,
  REPORT_SOURCE,
  REPORT_VERIFICATION_STATUS,
  isValidReportType,
  isValidUuid,
  validateStoredCommunityReport,
  type CommunityReport,
  type ValidationResult,
} from '../domain/communityReport.ts'

/** Cuerpo exacto que espera `POST /api/v1/reports` (`extra="forbid"`). */
export interface SyncPayload extends Record<string, unknown> {
  id: string
  type: string
  description: string | null
  latitude: number
  longitude: number
  createdAt: string
  source: string
  animalContext?: string | null
  animalKind?: string
}
/**
 * Construye el cuerpo del envío sin alterar la identidad del reporte.
 *
 * Se envían únicamente los campos declarados por el backend: `schemaVersion`,
 * `verificationStatus` y `syncStatus` son estado local y el servidor los
 * rechazaría como campos extra.
 */
export function buildSyncPayload(report: CommunityReport): SyncPayload {
  const payload: SyncPayload = {
    id: report.id,
    type: report.type,
    description: report.description,
    latitude: report.latitude,
    longitude: report.longitude,
    createdAt: report.createdAt,
    source: REPORT_SOURCE,
  }

  if (report.type === 'ANIMAL_ON_PATH') {
    payload.animalContext = report.animalContext ?? null
    if (report.animalKind) payload.animalKind = report.animalKind
  }

  return payload
}

/**
 * Normaliza una marca de tiempo del servidor al formato canónico de la app.
 *
 * El backend puede devolver `Z` o `+00:00`, con o sin fracción de segundo. Se
 * conserva el instante exacto y solo se ajusta la representación.
 */
export function toAppIsoUtc(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|z|\+00:00)$/.exec(
    value.trim(),
  )
  if (!match) return null
  const millis = match[2] ? match[2].slice(0, 3).padEnd(3, '0') : '000'
  return `${match[1]}.${millis}Z`
}

/**
 * Valida la respuesta de un reporte remoto y la convierte en registro local.
 *
 * Rechaza cualquier respuesta que intente presentar el reporte como verificado
 * o que no confirme la sincronización.
 */
export function parseRemoteReport(raw: unknown): ValidationResult<CommunityReport> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['La respuesta remota no contiene un reporte.'] }
  }

  const record = raw as Record<string, unknown>
  const errors: string[] = []

  if (record.source !== REPORT_SOURCE) {
    errors.push('La procedencia del reporte remoto no es comunitaria.')
  }
  if (record.verificationStatus !== REPORT_VERIFICATION_STATUS) {
    errors.push('Un reporte remoto no puede llegar verificado en terreno.')
  }
  if (record.syncStatus !== 'SYNCED') {
    errors.push('El servidor no confirmó el estado de sincronización.')
  }
  if (!isValidUuid(record.id)) {
    errors.push('Identificador remoto no válido.')
  }
  if (!isValidReportType(record.type)) {
    errors.push('Categoría remota no válida.')
  }

  const createdAt = toAppIsoUtc(record.createdAt)
  if (!createdAt) {
    errors.push('Fecha remota no válida.')
  }

  if (errors.length > 0) return { ok: false, errors }

  return validateStoredCommunityReport({
    schemaVersion: SCHEMA_VERSION,
    id: record.id,
    type: record.type,
    description: record.description ?? null,
    latitude: record.latitude,
    longitude: record.longitude,
    createdAt,
    source: REPORT_SOURCE,
    verificationStatus: REPORT_VERIFICATION_STATUS,
    syncStatus: 'SYNCED',
    ...(record.type === 'ANIMAL_ON_PATH'
      ? {
          animalContext: record.animalContext ?? undefined,
          animalKind: record.animalKind ?? null,
        }
      : {}),
  })
}

export type SyncEligibility =
  | { ok: true }
  | { ok: false; reason: 'NOT_PENDING' | 'ANIMAL_CONTEXT_REQUIRED' }

/**
 * Decide si un reporte local puede enviarse sin provocar un rechazo previsible.
 *
 * Los registros históricos `ANIMAL_ON_PATH` sin `animalContext` se conservan
 * intactos en el dispositivo: el backend los rechaza y no se inventa contexto.
 */
export function checkSyncEligibility(report: CommunityReport): SyncEligibility {
  if (report.syncStatus === 'SYNCED') return { ok: false, reason: 'NOT_PENDING' }
  if (report.type === 'ANIMAL_ON_PATH' && !report.animalContext) {
    return { ok: false, reason: 'ANIMAL_CONTEXT_REQUIRED' }
  }
  return { ok: true }
}

export type SyncResponseKind = 'CONFIRMED' | 'CONFLICT' | 'REJECTED' | 'RETRY'

export interface SyncResponseDecision {
  kind: SyncResponseKind
  reason: string
  report?: CommunityReport
  retryAfterMs?: number
}

/**
 * Interpreta el resultado de un envío.
 *
 * - 200/201 con cuerpo válido → CONFIRMED.
 * - 409 → CONFLICT (el UUID existe con otro contenido; no se reintenta solo).
 * - 429 → RETRY (límite temporal del servidor).
 * - Otros 4xx → REJECTED (el servidor no acepta este reporte).
 * - 5xx, red o cuerpo inesperado → RETRY (se conserva pendiente).
 */
export function classifySyncResponse(
  status: number,
  body: unknown,
  retryAfterSeconds?: number | null,
): SyncResponseDecision {
  if (status === 200 || status === 201) {
    const parsed = parseRemoteReport(body)
    if (!parsed.ok) {
      return { kind: 'RETRY', reason: 'INVALID_CONFIRMATION' }
    }
    return { kind: 'CONFIRMED', reason: 'CONFIRMED', report: parsed.value }
  }

  if (status === 409) return { kind: 'CONFLICT', reason: 'CONFLICT' }

  if (status === 429) {
    const seconds =
      typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)
        ? Math.max(0, retryAfterSeconds)
        : 60
    return { kind: 'RETRY', reason: 'RATE_LIMITED', retryAfterMs: seconds * 1000 }
  }

  if (status >= 400 && status < 500) {
    return { kind: 'REJECTED', reason: `HTTP_${status}` }
  }

  return { kind: 'RETRY', reason: `HTTP_${status}` }
}

export interface RemotePageParse {
  ok: boolean
  items: unknown[]
  nextCursor: string | null
  reason: string
}

/** Interpreta una página de `GET /api/v1/reports` tolerando respuestas parciales. */
export function parseRemotePage(raw: unknown): RemotePageParse {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, items: [], nextCursor: null, reason: 'INVALID_PAGE' }
  }
  const page = raw as Record<string, unknown>
  if (!Array.isArray(page.items)) {
    return { ok: false, items: [], nextCursor: null, reason: 'INVALID_ITEMS' }
  }
  const nextCursor =
    typeof page.nextCursor === 'string' && page.nextCursor.length > 0
      ? page.nextCursor
      : null
  return { ok: true, items: page.items, nextCursor, reason: 'OK' }
}

export interface MergeOutcome {
  merged: CommunityReport[]
  addedIds: string[]
  skippedIds: string[]
  rejectedIds: string[]
}

function sortByNewest(reports: CommunityReport[]): CommunityReport[] {
  return [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * Fusiona registros remotos con los locales por UUID.
 *
 * - Un UUID ya presente localmente nunca se sobrescribe (ni pendiente ni
 *   sincronizado): se conserva la copia del dispositivo.
 * - Un registro remoto inválido se descarta y se informa; no se inventa nada.
 */
export function mergeRemoteReports(
  local: readonly CommunityReport[],
  remote: readonly unknown[],
): MergeOutcome {
  const byId = new Map<string, CommunityReport>()
  for (const report of local) byId.set(report.id, report)

  const addedIds: string[] = []
  const skippedIds: string[] = []
  const rejectedIds: string[] = []

  for (const raw of remote) {
    const parsed = parseRemoteReport(raw)
    if (!parsed.ok) {
      const candidate = (raw as Record<string, unknown> | null)?.id
      rejectedIds.push(isValidUuid(candidate) ? candidate : 'INVALID')
      continue
    }
    if (byId.has(parsed.value.id)) {
      skippedIds.push(parsed.value.id)
      continue
    }
    byId.set(parsed.value.id, parsed.value)
    addedIds.push(parsed.value.id)
  }

  return { merged: sortByNewest([...byId.values()]), addedIds, skippedIds, rejectedIds }
}

/** Evita dos envíos simultáneos del mismo UUID (incluso entre ejecuciones). */
export interface SyncGate {
  tryAcquire(id: string): boolean
  release(id: string): void
  held(): number
}

export function createSyncGate(): SyncGate {
  const inFlight = new Set<string>()
  return {
    tryAcquire(id: string): boolean {
      if (inFlight.has(id)) return false
      inFlight.add(id)
      return true
    },
    release(id: string): void {
      inFlight.delete(id)
    },
    held(): number {
      return inFlight.size
    },
  }
}

/** Puerta compartida por toda la aplicación: nunca dos envíos del mismo UUID. */
export const sharedSyncGate: SyncGate = createSyncGate()

export interface SyncHttpResponse {
  status: number
  body: unknown
  retryAfterSeconds?: number | null
}

export interface SyncTransport {
  post(report: CommunityReport, payload: SyncPayload): Promise<SyncHttpResponse>
}

export interface SyncRunOptions {
  reports: readonly CommunityReport[]
  transport: SyncTransport
  /** Solo se invoca tras una confirmación válida del backend. */
  onConfirmed?: (report: CommunityReport) => Promise<unknown>
  gate?: SyncGate
  maxReports?: number
}

export interface SyncRunResult {
  attempted: number
  syncedIds: string[]
  conflictIds: string[]
  rejectedIds: string[]
  retryIds: string[]
  skippedIds: string[]
}

/**
 * Envía en secuencia los reportes pendientes.
 *
 * Un fallo individual nunca interrumpe el lote ni borra datos: el reporte
 * permanece `PENDING_LOCAL` hasta que el backend confirme el mismo UUID.
 */
export async function syncPendingReports(
  options: SyncRunOptions,
): Promise<SyncRunResult> {
  const gate = options.gate ?? sharedSyncGate
  const limit = options.maxReports ?? 50
  const result: SyncRunResult = {
    attempted: 0,
    syncedIds: [],
    conflictIds: [],
    rejectedIds: [],
    retryIds: [],
    skippedIds: [],
  }

  const pending = options.reports.filter((r) => r.syncStatus === 'PENDING_LOCAL')

  for (const report of pending) {
    if (result.attempted >= limit) {
      result.skippedIds.push(report.id)
      continue
    }
    if (!checkSyncEligibility(report).ok) {
      result.skippedIds.push(report.id)
      continue
    }
    if (!gate.tryAcquire(report.id)) {
      result.skippedIds.push(report.id)
      continue
    }

    result.attempted += 1

    try {
      const response = await options.transport.post(report, buildSyncPayload(report))
      const decision = classifySyncResponse(
        response.status,
        response.body,
        response.retryAfterSeconds,
      )

      if (decision.kind === 'CONFIRMED' && decision.report) {
        let persisted = false
        if (options.onConfirmed) {
          try {
            await options.onConfirmed(decision.report)
            persisted = true
          } catch {
            // La confirmación llegó pero el estado local no pudo guardarse:
            // el reporte sigue pendiente y se reintentará sin duplicar.
            persisted = false
          }
        }
        if (persisted || !options.onConfirmed) {
          result.syncedIds.push(report.id)
        } else {
          result.retryIds.push(report.id)
        }
        continue
      }

      if (decision.kind === 'CONFLICT') {
        result.conflictIds.push(report.id)
      } else if (decision.kind === 'REJECTED') {
        result.rejectedIds.push(report.id)
      } else {
        result.retryIds.push(report.id)
      }
    } catch {
      result.retryIds.push(report.id)
    } finally {
      gate.release(report.id)
    }
  }

  return result
}

/** Utilidad de lectura para la interfaz: estados sin jerga técnica. */
export function isSynced(report: CommunityReport): boolean {
  return report.syncStatus === 'SYNCED'
}

/** Identificador de un tombstone de eliminación recibido del servidor. */
export interface RemoteTombstone {
  reportId: string
  deletedAt: string
  deletedBy: string | null
  version: number
}

export type TombstoneValidationResult =
  | { ok: true; value: RemoteTombstone }
  | { ok: false; errors: string[] }

/**
 * Valida un tombstone de eliminación remoto y lo convierte en registro local.
 * Rechaza cualquier registro sin identificador válido o sin fecha de eliminación.
 */
export function parseRemoteTombstone(raw: unknown): TombstoneValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['El tombstone remoto no es un objeto válido.'] }
  }
  const record = raw as Record<string, unknown>
  const errors: string[] = []

  if (!isValidUuid(record.reportId)) {
    errors.push('Identificador de reporte del tombstone no válido.')
  }
  if (typeof record.deletedAt !== 'string' || record.deletedAt.length === 0) {
    errors.push('Fecha de eliminación del tombstone no válida.')
  }

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    value: {
      reportId: record.reportId as string,
      deletedAt: record.deletedAt as string,
      deletedBy:
        typeof record.deletedBy === 'string' || record.deletedBy === null
          ? (record.deletedBy as string | null)
          : null,
      version:
        typeof record.version === 'number' && Number.isFinite(record.version)
          ? record.version
          : 1,
    },
  }
}

/**
 * Filtra reportes locales que han sido eliminados remotamente mediante tombstone.
 *
 * Devuelve los reportes que deben conservarse (sin tombstone vigente) y los
 * identificadores de los que deben eliminarse localmente.
 */
export function filterDeletedReports(
  reports: readonly CommunityReport[],
  tombstones: readonly RemoteTombstone[],
): { kept: CommunityReport[]; removedIds: string[] } {
  const deletedIds = new Set(tombstones.map((t) => t.reportId))
  const kept: CommunityReport[] = []
  const removedIds: string[] = []

  for (const report of reports) {
    if (deletedIds.has(report.id)) {
      removedIds.push(report.id)
    } else {
      kept.push(report)
    }
  }

  return { kept, removedIds }
}
