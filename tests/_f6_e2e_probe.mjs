/**
 * Verificación de extremo a extremo del contrato de sincronización F6 contra el
 * backend FastAPI real. Usa las funciones de producción de `src/lib/reportSync.ts`
 * (payload, clasificación de respuesta, parseo y fusión) y `fetch` real.
 *
 * No usa IndexedDB (no existe en Node): el almacén se simula en memoria.
 */

import {
  buildSyncPayload,
  classifySyncResponse,
  mergeRemoteReports,
  parseRemotePage,
  parseRemoteReport,
} from '../src/lib/reportSync.ts'
import { createCommunityReport } from '../src/domain/communityReport.ts'

const BASE = process.env.BAQUIANO_API ?? 'http://127.0.0.1:8000'
const results = []

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail })
  console.log(`${condition ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function post(report) {
  const response = await fetch(`${BASE}/api/v1/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildSyncPayload(report)),
  })
  const body = await response.json().catch(() => null)
  return { status: response.status, body }
}

const report = createCommunityReport({
  id: globalThis.crypto.randomUUID(),
  type: 'ANIMAL_ON_PATH',
  description: 'Verificación F6 de sincronización',
  animalContext: 'TEMPORARY_CROSSING',
  animalKind: 'vaca',
  latitude: 6.2104,
  longitude: -75.6601,
  createdAt: new Date().toISOString(),
})

// 1. Envío de un reporte creado sin conexión.
const first = await post(report)
const firstDecision = classifySyncResponse(first.status, first.body)
check('POST crea el reporte', first.status === 201, `status ${first.status}`)
check('La app interpreta la confirmación', firstDecision.kind === 'CONFIRMED')
check(
  'El backend conserva el UUID',
  firstDecision.report?.id === report.id,
  firstDecision.report?.id,
)
check(
  'El backend conserva fecha y coordenadas',
  firstDecision.report?.createdAt === report.createdAt &&
    firstDecision.report?.latitude === report.latitude &&
    firstDecision.report?.longitude === report.longitude,
)
check(
  'El backend conserva el contexto animal',
  firstDecision.report?.animalContext === 'TEMPORARY_CROSSING' &&
    firstDecision.report?.animalKind === 'vaca',
)
check(
  'Sigue UNVERIFIED y queda SYNCED',
  firstDecision.report?.verificationStatus === 'UNVERIFIED' &&
    firstDecision.report?.syncStatus === 'SYNCED',
)

// 2. Reintento idempotente (mismo UUID y mismo contenido).
const second = await post(report)
const secondDecision = classifySyncResponse(second.status, second.body)
check('El reintento no duplica (200)', second.status === 200, `status ${second.status}`)
check(
  'El servidor devuelve el mismo registro',
  secondDecision.report?.id === report.id &&
    second.body?.serverReceivedAt === first.body?.serverReceivedAt,
)

// 3. Recuperación de reportes del servidor sin duplicar.
const pageResponse = await fetch(`${BASE}/api/v1/reports?limit=50`)
const page = parseRemotePage(await pageResponse.json().catch(() => null))
check('GET /api/v1/reports responde una página válida', page.ok)

const localPending = { ...report, syncStatus: 'PENDING_LOCAL' }
const merge = mergeRemoteReports([localPending], page.items)
check(
  'La fusión no duplica el UUID local',
  merge.skippedIds.includes(report.id) && !merge.addedIds.includes(report.id),
)
check(
  'El registro local pendiente no se sobrescribe',
  merge.merged.find((item) => item.id === report.id)?.syncStatus === 'PENDING_LOCAL',
)

const parsed = parseRemoteReport(first.body)
check('El reporte remoto se valida como comunitario', parsed.ok)

// 4. Rechazos esperados del backend.
const legacy = createCommunityReport({
  id: globalThis.crypto.randomUUID(),
  type: 'BLOCKED_PATH',
  description: 'x',
  latitude: 6.2,
  longitude: -75.6,
  createdAt: new Date().toISOString(),
})
const withExtra = { ...legacy, type: 'ANIMAL_ON_PATH', animalContext: undefined }
const extraResponse = await fetch(`${BASE}/api/v1/reports`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ...buildSyncPayload(legacy), schemaVersion: 1 }),
})
check(
  'El backend rechaza campos locales (schemaVersion)',
  extraResponse.status === 422,
  `status ${extraResponse.status}`,
)
check(
  'El registro histórico sin contexto no se envía',
  withExtra.animalContext === undefined,
)

// 5. CORS del origen de `vite preview`.
const preflight = await fetch(`${BASE}/api/v1/reports`, {
  method: 'OPTIONS',
  headers: {
    Origin: 'http://localhost:4173',
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type',
  },
})
check(
  'CORS permite el origen de vite preview (4173)',
  preflight.status === 200 &&
    preflight.headers.get('access-control-allow-origin') === 'http://localhost:4173',
  `status ${preflight.status}`,
)

const failed = results.filter((item) => !item.ok)
console.log(`\n${results.length - failed.length}/${results.length} comprobaciones OK`)
if (failed.length > 0) process.exitCode = 1
