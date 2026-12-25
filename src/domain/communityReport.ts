/**
 * Modelo tipado y validado para reportes comunitarios locales de BAQUIANO.
 *
 * Los valores de `schemaVersion`, `source`, `verificationStatus` y `syncStatus`
 * son controlados exclusivamente por la aplicación y nunca pueden ser
 * sobrescritos por los datos de entrada.
 *
 * Usa únicamente sintaxis TypeScript borrable para compatibilidad directa con
 * `node --test` en Node.js y con `tsc --noEmit` / Vite.
 */

export const SCHEMA_VERSION = 1 as const

export const REPORT_SOURCE = 'COMMUNITY_REPORT' as const
export const REPORT_VERIFICATION_STATUS = 'UNVERIFIED' as const

/**
 * Estados de sincronización admitidos para un reporte comunitario.
 *
 * - `PENDING_LOCAL`: existe solo en este dispositivo, pendiente de envío.
 * - `SYNCED`: el backend confirmó el mismo UUID con el mismo contenido.
 *
 * `SYNCED` NO significa verificado en terreno: `verificationStatus` permanece
 * siempre en `UNVERIFIED`.
 */
export const REPORT_SYNC_STATUSES = ['PENDING_LOCAL', 'SYNCED'] as const

export type ReportSyncStatus = (typeof REPORT_SYNC_STATUSES)[number]

/** Estado inicial que asigna siempre la aplicación al crear un reporte. */
export const REPORT_SYNC_STATUS: ReportSyncStatus = 'PENDING_LOCAL'

export const MAX_DESCRIPTION_LENGTH = 500
export const MAX_ANIMAL_KIND_LENGTH = 40

export const ANIMAL_CONTEXTS = [
  'LOOSE_ANIMAL',
  'RISK_BEHAVIOR',
  'TEMPORARY_CROSSING',
  'OTHER',
] as const

export type AnimalContext = (typeof ANIMAL_CONTEXTS)[number]

export const REPORT_TYPES = [
  'LANDSLIDE',
  'FALLEN_TREE',
  'FLOODING',
  'DAMAGED_BRIDGE',
  'BLOCKED_PATH',
  'ROAD_DAMAGE',
  'ANIMAL_ON_PATH',
  'OTHER',
] as const

export type ReportType = (typeof REPORT_TYPES)[number]

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  LANDSLIDE: 'Derrumbe',
  FALLEN_TREE: 'Árbol caído',
  FLOODING: 'Inundación',
  DAMAGED_BRIDGE: 'Puente dañado',
  BLOCKED_PATH: 'Camino obstruido',
  ROAD_DAMAGE: 'Vía dañada',
  ANIMAL_ON_PATH: 'Animal en la vía',
  OTHER: 'Otro',
}

export const REPORT_TYPE_OPTIONS: ReadonlyArray<{ value: ReportType; label: string }> =
  REPORT_TYPES.map((value) => ({ value, label: REPORT_TYPE_LABELS[value] }))

export interface CommunityReport {
  readonly schemaVersion: typeof SCHEMA_VERSION
  readonly id: string
  readonly type: ReportType
  readonly description: string | null
  readonly latitude: number
  readonly longitude: number
  readonly createdAt: string
  readonly source: typeof REPORT_SOURCE
  readonly verificationStatus: typeof REPORT_VERIFICATION_STATUS
  readonly syncStatus: ReportSyncStatus
  readonly animalContext?: AnimalContext
  readonly animalKind?: string | null
}

export interface CreateCommunityReportInput {
  id: string
  type: unknown
  description?: unknown
  latitude: unknown
  longitude: unknown
  createdAt?: unknown
  // Campos reservados opcionales solo para tipar intentos de inyección en pruebas;
  // la fábrica siempre los ignora y asigna los valores oficiales de la app.
  schemaVersion?: unknown
  source?: unknown
  verificationStatus?: unknown
  syncStatus?: unknown
  animalContext?: unknown
  animalKind?: unknown
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: string[] }

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const ISO_UTC_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/

const REPORT_TYPE_SET: ReadonlySet<string> = new Set(REPORT_TYPES)
const ANIMAL_CONTEXT_SET: ReadonlySet<string> = new Set(ANIMAL_CONTEXTS)
const REPORT_SYNC_STATUS_SET: ReadonlySet<string> = new Set(REPORT_SYNC_STATUSES)

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value)
}

export function isValidReportType(value: unknown): value is ReportType {
  return typeof value === 'string' && REPORT_TYPE_SET.has(value)
}

export function isValidAnimalContext(value: unknown): value is AnimalContext {
  return typeof value === 'string' && ANIMAL_CONTEXT_SET.has(value)
}

export function isValidSyncStatus(value: unknown): value is ReportSyncStatus {
  return typeof value === 'string' && REPORT_SYNC_STATUS_SET.has(value)
}

export function normalizeAnimalKind(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, value: null }
  if (typeof value !== 'string') {
    return { ok: false, error: 'El tipo de animal debe ser texto o estar vacío.' }
  }
  const trimmed = value.trim()
  if (trimmed.length > MAX_ANIMAL_KIND_LENGTH) {
    return {
      ok: false,
      error: `El tipo de animal no puede superar ${MAX_ANIMAL_KIND_LENGTH} caracteres.`,
    }
  }
  return { ok: true, value: trimmed.length === 0 ? null : trimmed }
}

function validateAnimalFields(
  input: CreateCommunityReportInput | Record<string, unknown>,
  type: ReportType,
  required: boolean,
): { context?: AnimalContext; kind: string | null; errors: string[] } {
  const errors: string[] = []
  const context = input.animalContext
  const kindResult = normalizeAnimalKind(input.animalKind)

  if (!kindResult.ok) errors.push(kindResult.error)

  if (type === 'ANIMAL_ON_PATH') {
    if (required && !isValidAnimalContext(context)) {
      errors.push('Selecciona la situación del animal.')
    } else if (context !== undefined && context !== null && !isValidAnimalContext(context)) {
      errors.push('La situación del animal no es válida.')
    }
  } else {
    if (context !== undefined && context !== null) {
      errors.push('La situación del animal solo aplica a esta categoría.')
    }
    if (kindResult.ok && kindResult.value !== null) {
      errors.push('El tipo de animal solo aplica a esta categoría.')
    }
  }

  return {
    context: isValidAnimalContext(context) ? context : undefined,
    kind: kindResult.ok ? kindResult.value : null,
    errors,
  }
}

export function isValidCoordinates(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  )
}

export function isValidIsoUtc(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = ISO_UTC_REGEX.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])

  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false
  if (hour > 23 || minute > 59 || second > 59) return false

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return false

  // Evita fechas imposibles normalizadas por Date (ej. 2026-02-30).
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day &&
    parsed.getUTCHours() === hour &&
    parsed.getUTCMinutes() === minute &&
    parsed.getUTCSeconds() === second
  )
}

/**
 * Normaliza la descripción opcional:
 * - `null`, `undefined` o solo espacios → `null`
 * - string no vacío de hasta 500 caracteres → string recortado
 * - más de 500 caracteres o tipo inválido → error
 */
export function normalizeDescription(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) {
    return { ok: true, value: null }
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'La descripción debe ser texto o estar vacía.' }
  }
  if (value.length > MAX_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: `La descripción no puede superar ${MAX_DESCRIPTION_LENGTH} caracteres.`,
    }
  }
  const trimmed = value.trim()
  return { ok: true, value: trimmed.length === 0 ? null : trimmed }
}

/**
 * Valida y construye un `CommunityReport` nuevo.
 * Siempre impone `schemaVersion`, `source`, `verificationStatus` y `syncStatus`
 * desde la aplicación, ignorando cualquier valor recibido para esos campos.
 */
export function validateCommunityReportInput(
  input: CreateCommunityReportInput,
): ValidationResult<CommunityReport> {
  const errors: string[] = []

  if (!input || typeof input !== 'object') {
    return { ok: false, errors: ['Los datos del reporte no son válidos.'] }
  }

  if (!isValidUuid(input.id)) {
    errors.push('El identificador del reporte debe ser un UUID válido.')
  }

  if (!isValidReportType(input.type)) {
    errors.push('La categoría seleccionada no es válida.')
  }

  if (!isValidCoordinates(input.latitude, input.longitude)) {
    errors.push(
      'Las coordenadas deben ser números finitos dentro de latitud [-90, 90] y longitud [-180, 180].',
    )
  }

  const animalFields = isValidReportType(input.type)
    ? validateAnimalFields(input, input.type, true)
    : { context: undefined, kind: null, errors: [] }
  errors.push(...animalFields.errors)

  const descResult = normalizeDescription(input.description)
  if (!descResult.ok) {
    errors.push(descResult.error)
  }

  const createdAtCandidate =
    input.createdAt === undefined ? new Date().toISOString() : input.createdAt

  if (!isValidIsoUtc(createdAtCandidate)) {
    errors.push('La fecha de creación debe estar en formato ISO 8601 UTC válido.')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      schemaVersion: SCHEMA_VERSION,
      id: input.id,
      type: input.type as ReportType,
      description: descResult.ok ? descResult.value : null,
      latitude: input.latitude as number,
      longitude: input.longitude as number,
      createdAt: createdAtCandidate as string,
      source: REPORT_SOURCE,
      verificationStatus: REPORT_VERIFICATION_STATUS,
      syncStatus: REPORT_SYNC_STATUS,
      ...(input.type === 'ANIMAL_ON_PATH'
        ? { animalContext: animalFields.context, animalKind: animalFields.kind }
        : {}),
    },
  }
}

export function createCommunityReport(
  input: CreateCommunityReportInput,
): CommunityReport {
  const result = validateCommunityReportInput(input)
  if (!result.ok) {
    throw new Error(result.errors.join(' '))
  }
  return result.value
}

/**
 * Valida estrictamente un registro recuperado desde almacenamiento local.
 * A diferencia de la creación, rechaza cualquier registro cuyos campos
 * reservados hayan sido alterados.
 */
export function validateStoredCommunityReport(
  raw: unknown,
): ValidationResult<CommunityReport> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['Registro almacenado con formato inválido.'] }
  }

  const record = raw as Record<string, unknown>
  const errors: string[] = []

  if (record.schemaVersion !== SCHEMA_VERSION) {
    errors.push('Versión de esquema no compatible.')
  }
  if (record.source !== REPORT_SOURCE) {
    errors.push('Procedencia del reporte no válida.')
  }
  if (record.verificationStatus !== REPORT_VERIFICATION_STATUS) {
    errors.push('Estado de verificación del reporte no válido.')
  }
  if (!isValidSyncStatus(record.syncStatus)) {
    errors.push('Estado de sincronización del reporte no válido.')
  }
  if (!isValidUuid(record.id)) {
    errors.push('Identificador UUID almacenado no válido.')
  }
  if (!isValidReportType(record.type)) {
    errors.push('Categoría almacenada no válida.')
  }
  if (!isValidCoordinates(record.latitude, record.longitude)) {
    errors.push('Coordenadas almacenadas no válidas.')
  }

  const animalFields = isValidReportType(record.type)
    ? validateAnimalFields(record, record.type, false)
    : { context: undefined, kind: null, errors: [] }
  errors.push(...animalFields.errors)

  const descResult = normalizeDescription(record.description)
  if (!descResult.ok) {
    errors.push(descResult.error)
  }

  if (!isValidIsoUtc(record.createdAt)) {
    errors.push('Fecha ISO UTC almacenada no válida.')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      schemaVersion: SCHEMA_VERSION,
      id: record.id as string,
      type: record.type as ReportType,
      description: descResult.ok ? descResult.value : null,
      latitude: record.latitude as number,
      longitude: record.longitude as number,
      createdAt: record.createdAt as string,
      source: REPORT_SOURCE,
      verificationStatus: REPORT_VERIFICATION_STATUS,
      syncStatus: record.syncStatus as ReportSyncStatus,
      ...(record.type === 'ANIMAL_ON_PATH'
        ? {
            ...(animalFields.context ? { animalContext: animalFields.context } : {}),
            ...(animalFields.kind !== null ? { animalKind: animalFields.kind } : {}),
          }
        : {}),
    },
  }
}

export function generateReportId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  // Respaldo estándar RFC 4122 v4 únicamente si crypto.randomUUID no existe.
  const bytes = new Uint8Array(16)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    throw new Error('No hay generador criptográfico disponible para crear UUID.')
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function shortReportId(id: string): string {
  return id.slice(0, 8).toUpperCase()
}

export function formatReportDate(isoUtc: string): string {
  if (!isValidIsoUtc(isoUtc)) return 'Fecha no válida'
  try {
    return new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(isoUtc))
  } catch {
    return isoUtc
  }
}
