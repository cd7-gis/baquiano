/**
 * Servicio de sincronización comunitaria (F6).
 *
 * Une el núcleo puro de `reportSync.ts` con el transporte HTTP real y con
 * IndexedDB. Los componentes visuales no conocen `fetch` ni el contrato: solo
 * llaman a `syncCommunityReports()` y leen el resumen devuelto.
 *
 * Principios:
 * - Ningún fallo de red, timeout o error HTTP elimina datos locales.
 * - Solo se marca `SYNCED` tras una confirmación válida del backend.
 * - La recuperación de reportes remotos nunca sobrescribe un registro local.
 */

import type { CommunityReport } from '../domain/communityReport'
import {
  deleteReport,
  getAllReports,
  getLocalTombstones,
  markReportSynced,
  saveRemoteReport,
} from './reportStore'
import {
  filterDeletedReports,
  parseRemoteTombstone,
  type RemoteTombstone,
  type SyncPayload,
  type SyncTransport,
  mergeRemoteReports,
  parseRemotePage,
  sharedSyncGate,
  syncPendingReports,
} from './reportSync'

/**
 * Backend local de desarrollo. En producción debe configurarse mediante
 * `VITE_BAQUIANO_API_BASE`; fuera de localhost y sin variable de entorno la
 * sincronización queda desactivada en lugar de apuntar a un servidor inventado.
 */
export const DEFAULT_API_BASE = 'http://127.0.0.1:8000'

const REQUEST_TIMEOUT_MS = 12_000
const REMOTE_PAGE_LIMIT = 50
const MAX_REMOTE_PAGES = 4
const MAX_PUSH_PER_RUN = 50

interface RawResponse {
  status: number
  body: unknown
  retryAfterSeconds: number | null
}

function isLocalHost(): boolean {
  if (typeof window === 'undefined' || !window.location) return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/**
 * Resuelve la base del backend.
 * - `VITE_BAQUIANO_API_BASE` explícita manda siempre.
 * - `disabled` o cadena vacía desactivan la sincronización.
 * - Sin variable, solo se usa el backend local cuando la app corre en localhost.
 */
export function resolveApiBase(): string | null {
  const env =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}
  const configured =
    typeof env.VITE_BAQUIANO_API_BASE === 'string'
      ? env.VITE_BAQUIANO_API_BASE.trim()
      : ''

  if (configured.length > 0) {
    if (configured.toLowerCase() === 'disabled') return null
    return configured.replace(/\/+$/, '')
  }

  return isLocalHost() ? DEFAULT_API_BASE : null
}

export function isSyncConfigured(): boolean {
  return resolveApiBase() !== null
}

async function requestJson(url: string, init: RequestInit): Promise<RawResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const retryAfterHeader = response.headers.get('Retry-After')
    const retryAfter = retryAfterHeader === null ? null : Number(retryAfterHeader)

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    return {
      status: response.status,
      body,
      retryAfterSeconds: retryAfter !== null && Number.isFinite(retryAfter) ? retryAfter : null,
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Clave de localStorage donde el frontend puede guardar el token de acceso. */
const AUTH_TOKEN_KEY = 'baquiano_auth_token'

function readAccessToken(): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

function createFetchTransport(base: string): SyncTransport {
  return {
    async post(_report: CommunityReport, payload: SyncPayload) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      const token = readAccessToken()
      if (token) headers['Authorization'] = `Bearer ${token}`
      const response = await requestJson(`${base}/api/v1/reports`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      })
      return {
        status: response.status,
        body: response.body,
        retryAfterSeconds: response.retryAfterSeconds,
      }
    },
  }
}

export interface SyncSummary {
  configured: boolean
  offline: boolean
  attempted: number
  pushed: number
  pulled: number
  conflicts: number
  rejected: number
  failed: number
  skipped: number
}

function emptySummary(configured: boolean): SyncSummary {
  return {
    configured,
    offline: false,
    attempted: 0,
    pushed: 0,
    pulled: 0,
    conflicts: 0,
    rejected: 0,
    failed: 0,
    skipped: 0,
  }
}

/**
 * Ejecuta un ciclo completo: envía pendientes y recupera reportes del servidor.
 * Nunca lanza: cualquier fallo se refleja en el resumen y los datos locales
 * permanecen intactos.
 */
export async function syncCommunityReports(): Promise<SyncSummary> {
  const base = resolveApiBase()
  const summary = emptySummary(base !== null)
  if (!base) return summary

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    summary.offline = true
    return summary
  }

  let local: CommunityReport[]
  try {
    local = await getAllReports()
  } catch {
    summary.failed += 1
    return summary
  }

  const pushResult = await syncPendingReports({
    reports: local,
    transport: createFetchTransport(base),
    gate: sharedSyncGate,
    maxReports: MAX_PUSH_PER_RUN,
    onConfirmed: async (report) => {
      await markReportSynced(report.id)
    },
  })

  summary.attempted = pushResult.attempted
  summary.pushed = pushResult.syncedIds.length
  summary.conflicts = pushResult.conflictIds.length
  summary.rejected = pushResult.rejectedIds.length
  summary.failed = pushResult.retryIds.length
  summary.skipped = pushResult.skippedIds.length

  const remoteItems: unknown[] = []
  let cursor: string | null = null

  for (let page = 0; page < MAX_REMOTE_PAGES; page += 1) {
    const query = `limit=${REMOTE_PAGE_LIMIT}${
      cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
    }`
    let response: RawResponse
    try {
      const headers: Record<string, string> = {}
      const token = readAccessToken()
      if (token) headers['Authorization'] = `Bearer ${token}`
      response = await requestJson(`${base}/api/v1/reports?${query}`, {
        method: 'GET',
        headers,
      })
    } catch {
      break
    }
    if (response.status !== 200) break

    const parsed = parseRemotePage(response.body)
    if (!parsed.ok) break

    remoteItems.push(...parsed.items)
    if (!parsed.nextCursor) break
    cursor = parsed.nextCursor
  }

  if (remoteItems.length === 0) return summary

  let current: CommunityReport[]
  try {
    current = await getAllReports()
  } catch {
    return summary
  }

  const merge = mergeRemoteReports(current, remoteItems)
  for (const id of merge.addedIds) {
    const record = merge.merged.find((item) => item.id === id)
    if (!record) continue
    try {
      if (await saveRemoteReport(record)) summary.pulled += 1
    } catch {
      // Un registro remoto no guardable no afecta a los datos locales.
    }
  }

  // --- Tombstones remotos: eliminar localmente los reportes borrados en el servidor ---
  try {
    const headers: Record<string, string> = {}
    const token = readAccessToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    const deletedResponse = await requestJson(`${base}/api/v1/reports/deleted`, {
      method: 'GET',
      headers,
    })
    if (deletedResponse.status === 200 && Array.isArray(deletedResponse.body)) {
      const tombstones: RemoteTombstone[] = []
      for (const raw of deletedResponse.body) {
        const parsed = parseRemoteTombstone(raw)
        if (parsed.ok) tombstones.push(parsed.value)
      }
      const refreshed = await getAllReports()
      const { removedIds } = filterDeletedReports(refreshed, tombstones)
      for (const id of removedIds) {
        try {
          await deleteReport(id)
        } catch {
          // Un reporte ya eliminado localmente no interrumpe el ciclo.
        }
      }
    }
  } catch {
    // El backend puede no exponer /deleted; no bloquea la sincronización.
  }

  // --- Tombstones locales pendientes: intentar confirmar la eliminación en el servidor ---
  try {
    const localTombstones = await getLocalTombstones()
    for (const tombstone of localTombstones) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        const token = readAccessToken()
        if (token) headers['Authorization'] = `Bearer ${token}`
        await requestJson(`${base}/api/v1/reports/${encodeURIComponent(tombstone.reportId)}`, {
          method: 'DELETE',
          headers,
        })
      } catch {
        // Si el servidor ya lo borró o no existe, el tombstone local sigue como registro de auditoría.
      }
    }
  } catch {
    // IndexedDB no disponible: no bloquea la sincronización.
  }

  return summary
}
