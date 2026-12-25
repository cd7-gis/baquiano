/**
 * Pruebas del contrato de sincronización comunitaria (F6).
 *
 * Se ejecutan con `node --test tests` sobre el núcleo puro `src/lib/reportSync.ts`
 * y un almacén en memoria que reproduce las garantías de `reportStore.ts`
 * (`add` exclusivo, sin sobrescritura, confirmación antes de cambiar estado).
 *
 * La persistencia real en IndexedDB y el transporte HTTP real se validan aparte
 * en el navegador; aquí se prueba la lógica que decide qué se envía, qué se
 * confirma y qué se conserva.
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  createCommunityReport,
  validateStoredCommunityReport,
} from '../src/domain/communityReport.ts'
import {
  buildSyncPayload,
  checkSyncEligibility,
  classifySyncResponse,
  createSyncGate,
  mergeRemoteReports,
  parseRemotePage,
  parseRemoteReport,
  syncPendingReports,
  toAppIsoUtc,
} from '../src/lib/reportSync.ts'
import { es } from '../src/i18n/es.ts'
import { en } from '../src/i18n/en.ts'

const ID_A = '11111111-2222-4333-8444-555555555555'
const ID_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const ID_C = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff'
const CREATED = '2026-12-24T15:00:00.000Z'

function makeReport(overrides = {}) {
  return createCommunityReport({
    id: ID_A,
    type: 'BLOCKED_PATH',
    description: 'Camino obstruido por un árbol',
    latitude: 6.1842,
    longitude: -75.6421,
    createdAt: CREATED,
    ...overrides,
  })
}

/** Almacén en memoria con el mismo contrato que `reportStore.ts`. */
function createMemoryStore(initial = []) {
  const rows = new Map(initial.map((report) => [report.id, structuredClone(report)]))

  return {
    async add(report) {
      const checked = validateStoredCommunityReport(report)
      if (!checked.ok) {
        const error = new Error(checked.errors.join(' '))
        error.code = 'VALIDATION_ERROR'
        throw error
      }
      if (rows.has(checked.value.id)) {
        const error = new Error('ConstraintError: Duplicate key')
        error.code = 'DUPLICATE_ID'
        throw error
      }
      rows.set(checked.value.id, structuredClone(checked.value))
      return structuredClone(checked.value)
    },
    async getAll() {
      return [...rows.values()]
        .map((report) => structuredClone(report))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async markSynced(id) {
      const current = rows.get(id)
      if (!current) {
        const error = new Error('El reporte ya no existe en este dispositivo.')
        error.code = 'SYNC_ERROR'
        throw error
      }
      const next = { ...current, syncStatus: 'SYNCED' }
      rows.set(id, next)
      return structuredClone(next)
    },
    async saveRemote(report) {
      const checked = validateStoredCommunityReport(report)
      if (!checked.ok) {
        const error = new Error(checked.errors.join(' '))
        error.code = 'VALIDATION_ERROR'
        throw error
      }
      if (rows.has(checked.value.id)) return false
      rows.set(checked.value.id, structuredClone(checked.value))
      return true
    },
    size() {
      return rows.size
    },
  }
}

/** Respuesta del backend tal como la devuelve `POST /api/v1/reports`. */
function serverReport(report) {
  return {
    id: report.id,
    type: report.type,
    description: report.description,
    latitude: report.latitude,
    longitude: report.longitude,
    createdAt: report.createdAt,
    source: 'COMMUNITY_REPORT',
    verificationStatus: 'UNVERIFIED',
    syncStatus: 'SYNCED',
    serverReceivedAt: '2026-12-24T16:00:00.000000Z',
    ...(report.type === 'ANIMAL_ON_PATH'
      ? { animalContext: report.animalContext, animalKind: report.animalKind ?? null }
      : {}),
  }
}

function createFakeTransport(handler) {
  const calls = []
  return {
    calls,
    async post(report, payload) {
      calls.push({ report, payload })
      return handler(report, payload)
    },
  }
}

function confirmInto(store) {
  return async (report) => {
    await store.markSynced(report.id)
  }
}

describe('F6 — reporte creado sin conexión', () => {
  it('1-2. se guarda en el dispositivo y permanece pendiente hasta sincronizar', async () => {
    const store = createMemoryStore()
    const report = makeReport()

    await store.add(report)

    const stored = await store.getAll()
    assert.equal(stored.length, 1)
    assert.equal(stored[0].id, ID_A)
    assert.equal(stored[0].syncStatus, 'PENDING_LOCAL')
    assert.equal(stored[0].verificationStatus, 'UNVERIFIED')
    assert.equal(validateStoredCommunityReport(stored[0]).ok, true)
  })

  it('3-4. se envía al volver la conexión y solo entonces cambia de estado', async () => {
    const store = createMemoryStore()
    const report = makeReport()
    await store.add(report)

    const transport = createFakeTransport((target) => ({
      status: 201,
      body: serverReport(target),
    }))

    const result = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.equal(transport.calls.length, 1)
    assert.deepEqual(result.syncedIds, [ID_A])
    assert.deepEqual(result.retryIds, [])

    const [saved] = await store.getAll()
    assert.equal(saved.syncStatus, 'SYNCED')
    assert.equal(saved.verificationStatus, 'UNVERIFIED')
    assert.equal(saved.id, ID_A)
    assert.equal(saved.createdAt, CREATED)
    assert.equal(saved.latitude, report.latitude)
    assert.equal(saved.longitude, report.longitude)
    assert.equal(store.size(), 1)
  })

  it('no marca sincronizado por iniciar la petición ni con una confirmación inválida', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    const invalidConfirmation = createFakeTransport(() => ({
      status: 201,
      body: { id: ID_A },
    }))
    const first = await syncPendingReports({
      reports: await store.getAll(),
      transport: invalidConfirmation,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.deepEqual(first.syncedIds, [])
    assert.deepEqual(first.retryIds, [ID_A])
    assert.equal((await store.getAll())[0].syncStatus, 'PENDING_LOCAL')
  })
})

describe('F6 — fallos del servidor y reintentos', () => {
  it('5-6. un error HTTP 500 conserva el reporte pendiente en el dispositivo', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    const transport = createFakeTransport(() => ({ status: 500, body: { detail: 'boom' } }))
    const result = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.deepEqual(result.retryIds, [ID_A])
    assert.deepEqual(result.syncedIds, [])
    assert.equal((await store.getAll())[0].syncStatus, 'PENDING_LOCAL')
    assert.equal(store.size(), 1)
  })

  it('una excepción de red o un timeout no destruyen ni alteran el registro', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    const transport = createFakeTransport(() => {
      throw new Error('AbortError: timeout')
    })
    const result = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.deepEqual(result.retryIds, [ID_A])
    const [saved] = await store.getAll()
    assert.equal(saved.syncStatus, 'PENDING_LOCAL')
    assert.equal(saved.description, 'Camino obstruido por un árbol')
  })

  it('7. reintentar no genera duplicados ni reenvía lo ya confirmado', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    let status = 503
    const transport = createFakeTransport((target) =>
      status === 503
        ? { status: 503, body: null }
        : { status: 201, body: serverReport(target) },
    )
    const gate = createSyncGate()

    const firstRun = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate,
      onConfirmed: confirmInto(store),
    })
    assert.deepEqual(firstRun.retryIds, [ID_A])

    status = 201
    const secondRun = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate,
      onConfirmed: confirmInto(store),
    })
    assert.deepEqual(secondRun.syncedIds, [ID_A])

    const thirdRun = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate,
      onConfirmed: confirmInto(store),
    })
    assert.equal(thirdRun.attempted, 0)
    assert.deepEqual(thirdRun.syncedIds, [])

    assert.equal(transport.calls.length, 2)
    assert.equal(store.size(), 1)
    assert.equal((await store.getAll())[0].syncStatus, 'SYNCED')
  })

  it('un conflicto 409 se informa y no se reintenta automáticamente', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    const transport = createFakeTransport(() => ({ status: 409, body: null }))
    const result = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.deepEqual(result.conflictIds, [ID_A])
    assert.deepEqual(result.retryIds, [])
    assert.equal((await store.getAll())[0].syncStatus, 'PENDING_LOCAL')
  })

  it('no envía dos veces el mismo UUID en ejecuciones simultáneas', async () => {
    const store = createMemoryStore()
    await store.add(makeReport())

    const gate = createSyncGate()
    const started = []
    let releaseFirst = () => {}
    const transport = {
      async post(report) {
        started.push(report.id)
        await new Promise((resolve) => {
          releaseFirst = resolve
        })
        return { status: 201, body: serverReport(report) }
      },
    }

    const first = syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate,
      onConfirmed: confirmInto(store),
    })

    const second = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate,
      onConfirmed: confirmInto(store),
    })

    assert.equal(second.attempted, 0)
    assert.deepEqual(second.skippedIds, [ID_A])

    releaseFirst()
    const firstResult = await first

    assert.deepEqual(firstResult.syncedIds, [ID_A])
    assert.equal(started.length, 1)
    assert.equal(gate.held(), 0)
  })
})

describe('F6 — recuperación de reportes del servidor', () => {
  it('8-9. fusiona por UUID sin duplicar ni sobrescribir lo local', () => {
    const localPending = makeReport()
    const localSynced = { ...makeReport({ id: ID_B, createdAt: '2026-12-23T10:00:00.000Z' }), syncStatus: 'SYNCED' }

    const remote = [
      serverReport({ ...localPending, description: 'Contenido remoto distinto' }),
      serverReport({ ...makeReport({ id: ID_C, createdAt: '2026-12-22T09:00:00.000Z' }) }),
      { id: 'no-es-uuid', type: 'BLOCKED_PATH' },
    ]

    const outcome = mergeRemoteReports([localPending, localSynced], remote)

    assert.deepEqual(outcome.addedIds, [ID_C])
    assert.deepEqual(outcome.skippedIds, [ID_A])
    assert.equal(outcome.rejectedIds.length, 1)
    assert.equal(outcome.merged.length, 3)

    const kept = outcome.merged.find((report) => report.id === ID_A)
    assert.equal(kept.description, 'Camino obstruido por un árbol')
    assert.equal(kept.syncStatus, 'PENDING_LOCAL')

    const recovered = outcome.merged.find((report) => report.id === ID_C)
    assert.equal(recovered.syncStatus, 'SYNCED')
    assert.equal(recovered.verificationStatus, 'UNVERIFIED')
    assert.equal(recovered.createdAt, '2026-12-22T09:00:00.000Z')
  })

  it('un reporte recuperado no se inserta dos veces en el almacén', async () => {
    const store = createMemoryStore()
    const remoteReport = parseRemoteReport(
      serverReport(makeReport({ id: ID_C })),
    )
    assert.equal(remoteReport.ok, true)

    assert.equal(await store.saveRemote(remoteReport.value), true)
    assert.equal(await store.saveRemote(remoteReport.value), false)
    assert.equal(store.size(), 1)
  })

  it('tolera páginas parciales y fallos de conexión', () => {
    assert.equal(parseRemotePage({ items: [], nextCursor: null }).ok, true)
    assert.equal(parseRemotePage(null).ok, false)
    assert.equal(parseRemotePage({ items: 'nada' }).ok, false)
    const page = parseRemotePage({ items: [{ id: ID_A }], nextCursor: 'abc' })
    assert.equal(page.ok, true)
    assert.equal(page.nextCursor, 'abc')
  })
})

describe('F6 — contrato de envío', () => {
  it('10. conserva reportes históricos ANIMAL_ON_PATH sin animalContext sin enviarlos', async () => {
    const legacy = { ...makeReport(), type: 'ANIMAL_ON_PATH' }
    const stored = validateStoredCommunityReport(legacy)
    assert.equal(stored.ok, true)
    assert.equal(stored.value.animalContext, undefined)

    assert.deepEqual(checkSyncEligibility(stored.value), {
      ok: false,
      reason: 'ANIMAL_CONTEXT_REQUIRED',
    })

    const store = createMemoryStore([stored.value])
    const transport = createFakeTransport((target) => ({
      status: 201,
      body: serverReport(target),
    }))
    const result = await syncPendingReports({
      reports: await store.getAll(),
      transport,
      gate: createSyncGate(),
      onConfirmed: confirmInto(store),
    })

    assert.equal(transport.calls.length, 0)
    assert.deepEqual(result.skippedIds, [ID_A])
    const [saved] = await store.getAll()
    assert.equal(saved.type, 'ANIMAL_ON_PATH')
    assert.equal(saved.syncStatus, 'PENDING_LOCAL')
    assert.equal(store.size(), 1)
  })

  it('11. sincroniza ANIMAL_ON_PATH con su contexto y conserva UNVERIFIED', () => {
    const report = makeReport({
      type: 'ANIMAL_ON_PATH',
      animalContext: 'LOOSE_ANIMAL',
      animalKind: '  caballo  ',
    })
    const payload = buildSyncPayload(report)

    assert.equal(payload.animalContext, 'LOOSE_ANIMAL')
    assert.equal(payload.animalKind, 'caballo')
    assert.equal(payload.id, report.id)
    assert.equal(payload.createdAt, CREATED)

    const parsed = parseRemoteReport(serverReport(report))
    assert.equal(parsed.ok, true)
    assert.equal(parsed.value.animalContext, 'LOOSE_ANIMAL')
    assert.equal(parsed.value.animalKind, 'caballo')
    assert.equal(parsed.value.verificationStatus, 'UNVERIFIED')
    assert.equal(parsed.value.syncStatus, 'SYNCED')
  })

  it('el cuerpo enviado no incluye campos que el backend rechace', () => {
    const payload = buildSyncPayload(makeReport())
    assert.deepEqual(Object.keys(payload).sort(), [
      'createdAt',
      'description',
      'id',
      'latitude',
      'longitude',
      'source',
      'type',
    ])
    assert.equal('schemaVersion' in payload, false)
    assert.equal('verificationStatus' in payload, false)
    assert.equal('syncStatus' in payload, false)
  })

  it('12. rechaza categorías, contextos y estados inválidos', () => {
    const invalidType = parseRemoteReport({
      ...serverReport(makeReport()),
      type: 'FLOOD',
    })
    assert.equal(invalidType.ok, false)

    const invalidContext = parseRemoteReport({
      ...serverReport(makeReport({ type: 'ANIMAL_ON_PATH', animalContext: 'OTHER' })),
      animalContext: 'UNKNOWN',
    })
    assert.equal(invalidContext.ok, false)

    const verified = parseRemoteReport({
      ...serverReport(makeReport()),
      verificationStatus: 'VERIFIED',
    })
    assert.equal(verified.ok, false)

    const notConfirmed = parseRemoteReport({
      ...serverReport(makeReport()),
      syncStatus: 'PENDING_LOCAL',
    })
    assert.equal(notConfirmed.ok, false)

    const extraAnimalFields = validateStoredCommunityReport({
      ...makeReport(),
      animalContext: 'OTHER',
    })
    assert.equal(extraAnimalFields.ok, false)
  })

  it('13. mantiene UNVERIFIED después de sincronizar y nunca acepta verificado', () => {
    const parsed = parseRemoteReport(serverReport(makeReport()))
    assert.equal(parsed.ok, true)
    assert.equal(parsed.value.verificationStatus, 'UNVERIFIED')

    const attempted = parseRemoteReport({
      ...serverReport(makeReport()),
      verificationStatus: 'VERIFIED',
      syncStatus: 'SYNCED',
    })
    assert.equal(attempted.ok, false)
  })

  it('interpreta respuestas y normaliza marcas de tiempo del servidor', () => {
    const report = makeReport()

    assert.equal(
      classifySyncResponse(200, serverReport(report)).kind,
      'CONFIRMED',
    )
    assert.equal(
      classifySyncResponse(201, serverReport(report)).report.id,
      ID_A,
    )
    assert.equal(classifySyncResponse(409, null).kind, 'CONFLICT')
    assert.equal(classifySyncResponse(422, { detail: [] }).kind, 'REJECTED')
    assert.equal(classifySyncResponse(413, null).kind, 'REJECTED')
    assert.equal(classifySyncResponse(503, null).kind, 'RETRY')
    assert.equal(classifySyncResponse(201, null).kind, 'RETRY')

    const limited = classifySyncResponse(429, null, 30)
    assert.equal(limited.kind, 'RETRY')
    assert.equal(limited.retryAfterMs, 30000)

    assert.equal(toAppIsoUtc('2026-12-24T15:00:00Z'), '2026-12-24T15:00:00.000Z')
    assert.equal(toAppIsoUtc('2026-12-24T15:00:00+00:00'), '2026-12-24T15:00:00.000Z')
    assert.equal(toAppIsoUtc('2026-12-24T15:00:00.135160Z'), '2026-12-24T15:00:00.135Z')
    assert.equal(toAppIsoUtc('2026-12-24T15:00:00-05:00'), null)
    assert.equal(toAppIsoUtc('ayer'), null)
  })
})

describe('F6 — interfaz y paridad de idioma', () => {
  it('14. las claves de sincronización existen en ES y EN', () => {
    const keys = [
      'sync.title',
      'sync.note',
      'sync.button',
      'sync.running',
      'sync.offline',
      'sync.unavailable',
      'sync.resultNone',
      'sync.resultPushed',
      'sync.resultPulled',
      'sync.resultFailed',
      'sync.resultPartial',
      'sync.statusPendingLocal',
      'sync.statusSynced',
      'sync.tagSynced',
      'sync.statusNote',
      'popup.report.syncLabel',
      'popup.report.warningBodySynced',
      'store.error.SYNC_ERROR',
    ]

    for (const key of keys) {
      assert.equal(typeof es[key], 'string', `Falta ${key} en ES`)
      assert.equal(typeof en[key], 'string', `Falta ${key} en EN`)
      assert.ok(es[key].trim().length > 0, `${key} vacía en ES`)
      assert.ok(en[key].trim().length > 0, `${key} vacía en EN`)
    }

    assert.notEqual(es['sync.statusSynced'], en['sync.statusSynced'])
    assert.match(es['sync.resultPushed'], /\{count\}/)
    assert.match(en['sync.resultPartial'], /\{pushed\}/)
    assert.ok(es['sync.statusNote'].toLowerCase().includes('verificado'))
    assert.ok(en['sync.statusNote'].toLowerCase().includes('verified'))
  })
})
