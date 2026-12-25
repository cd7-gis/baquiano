import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_ANIMAL_KIND_LENGTH,
  REPORT_SOURCE,
  REPORT_SYNC_STATUS,
  REPORT_TYPES,
  REPORT_TYPE_LABELS,
  REPORT_VERIFICATION_STATUS,
  SCHEMA_VERSION,
  createCommunityReport,
  generateReportId,
  isValidCoordinates,
  isValidIsoUtc,
  isValidReportType,
  isValidUuid,
  normalizeDescription,
  normalizeAnimalKind,
  shortReportId,
  validateCommunityReportInput,
  validateStoredCommunityReport,
} from '../src/domain/communityReport.ts'

const VALID_ID = '11111111-2222-4333-8444-555555555555'
const SECOND_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const VALID_DATE = '2026-12-23T20:15:30.000Z'

function makeValidInput(overrides = {}) {
  return {
    id: VALID_ID,
    type: 'LANDSLIDE',
    description: 'Deslizamiento parcial sobre el borde del camino',
    latitude: 6.2154,
    longitude: -75.6543,
    createdAt: VALID_DATE,
    ...overrides,
  }
}

/**
 * Simulador en memoria del contrato de persistencia (add exclusivo, sin put,
 * confirmación tras commit, protección contra duplicados).
 * Nota: la persistencia real en IndexedDB se verifica aparte en el navegador.
 */
function createContractStore() {
  const rows = new Map()
  let shouldFailCommit = false
  let shouldFailDelete = false

  return {
    setFailCommit(value) {
      shouldFailCommit = value
    },
    setFailDelete(value) {
      shouldFailDelete = value
    },
    async add(report) {
      const checked = validateStoredCommunityReport(report)
      if (!checked.ok) {
        const err = new Error(checked.errors.join(' '))
        err.code = 'VALIDATION_ERROR'
        throw err
      }
      if (rows.has(checked.value.id)) {
        const err = new Error('ConstraintError: Duplicate key')
        err.code = 'DUPLICATE_ID'
        throw err
      }
      await Promise.resolve()
      if (shouldFailCommit) {
        const err = new Error('Transaction aborted before complete')
        err.code = 'WRITE_ERROR'
        throw err
      }
      rows.set(checked.value.id, structuredClone(checked.value))
      return structuredClone(checked.value)
    },
    async getAll() {
      return [...rows.values()]
        .map((r) => structuredClone(r))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async getById(id) {
      if (!isValidUuid(id)) {
        const err = new Error('Invalid UUID')
        err.code = 'VALIDATION_ERROR'
        throw err
      }
      const item = rows.get(id)
      return item ? structuredClone(item) : null
    },
    async delete(id) {
      if (!isValidUuid(id)) {
        const err = new Error('Invalid UUID')
        err.code = 'VALIDATION_ERROR'
        throw err
      }
      await Promise.resolve()
      if (shouldFailDelete) {
        const err = new Error('Delete transaction aborted')
        err.code = 'DELETE_ERROR'
        throw err
      }
      rows.delete(id)
    },
  }
}

describe('Modelo CommunityReport — categorías', () => {
  it('acepta todas las categorías permitidas y tiene etiqueta en español', () => {
    const expected = [
      'LANDSLIDE',
      'FALLEN_TREE',
      'FLOODING',
      'DAMAGED_BRIDGE',
      'BLOCKED_PATH',
      'ROAD_DAMAGE',
      'ANIMAL_ON_PATH',
      'OTHER',
    ]
    assert.deepEqual([...REPORT_TYPES], expected)

    for (const type of REPORT_TYPES) {
      assert.equal(isValidReportType(type), true)
      assert.equal(typeof REPORT_TYPE_LABELS[type], 'string')
      assert.ok(REPORT_TYPE_LABELS[type].length > 0)
      const report = createCommunityReport(
        makeValidInput({
          type,
          ...(type === 'ANIMAL_ON_PATH' ? { animalContext: 'OTHER' } : {}),
        }),
      )
      assert.equal(report.type, type)
      assert.equal(report.schemaVersion, 1)
      assert.equal(report.verificationStatus, 'UNVERIFIED')
      assert.equal(validateStoredCommunityReport(report).ok, true)
    }
  })

  it('rechaza categorías inválidas', () => {
    for (const bad of ['', 'UNKNOWN', 'landslide', 'FLOOD', null, undefined, 42]) {
      assert.equal(isValidReportType(bad), false)
      const res = validateCommunityReportInput(makeValidInput({ type: bad }))
      assert.equal(res.ok, false)
    }
  })
})

describe('Modelo CommunityReport — contexto animal', () => {
  it('exige contexto, normaliza animalKind y conserva schemaVersion 1', () => {
    const report = createCommunityReport(
      makeValidInput({
        type: 'ANIMAL_ON_PATH',
        animalContext: 'LOOSE_ANIMAL',
        animalKind: '  caballo  ',
      }),
    )
    assert.equal(report.animalContext, 'LOOSE_ANIMAL')
    assert.equal(report.animalKind, 'caballo')
    assert.equal(report.schemaVersion, 1)
    assert.equal(report.verificationStatus, 'UNVERIFIED')
    assert.equal(validateStoredCommunityReport(report).ok, true)
  })

  it('rechaza contexto ausente o inválido y animalKind mayor de 40', () => {
    assert.equal(validateCommunityReportInput(makeValidInput({ type: 'ANIMAL_ON_PATH' })).ok, false)
    assert.equal(
      validateCommunityReportInput(
        makeValidInput({ type: 'ANIMAL_ON_PATH', animalContext: 'UNKNOWN' }),
      ).ok,
      false,
    )
    assert.equal(normalizeAnimalKind('   ').value, null)
    assert.equal(normalizeAnimalKind('x'.repeat(MAX_ANIMAL_KIND_LENGTH + 1)).ok, false)
  })

  it('mantiene legibles registros animales históricos sin contexto', () => {
    const legacy = createCommunityReport(makeValidInput({ type: 'ANIMAL_ON_PATH', animalContext: 'OTHER' }))
    const { animalContext: _context, ...withoutContext } = legacy
    assert.equal(validateStoredCommunityReport(withoutContext).ok, true)
  })
})

describe('Modelo CommunityReport — coordenadas', () => {
  it('acepta coordenadas finitas dentro de los límites geográficos', () => {
    assert.equal(isValidCoordinates(6.22, -75.66), true)
    assert.equal(isValidCoordinates(-90, -180), true)
    assert.equal(isValidCoordinates(90, 180), true)
    assert.equal(isValidCoordinates(0, 0), true)
  })

  it('rechaza coordenadas fuera de rango, no finitas o no numéricas', () => {
    const invalidPairs = [
      [90.0001, -75.66],
      [-90.0001, -75.66],
      [6.22, 180.0001],
      [6.22, -180.0001],
      [NaN, -75.66],
      [6.22, Infinity],
      [-Infinity, -75.66],
      ['6.22', -75.66],
      [6.22, '-75.66'],
      [null, -75.66],
      [6.22, undefined],
    ]
    for (const [lat, lon] of invalidPairs) {
      assert.equal(isValidCoordinates(lat, lon), false)
      const res = validateCommunityReportInput(
        makeValidInput({ latitude: lat, longitude: lon }),
      )
      assert.equal(res.ok, false)
    }
  })
})

describe('Modelo CommunityReport — descripción', () => {
  it('normaliza null, undefined y solo espacios a null', () => {
    assert.deepEqual(normalizeDescription(null), { ok: true, value: null })
    assert.deepEqual(normalizeDescription(undefined), { ok: true, value: null })
    assert.deepEqual(normalizeDescription(''), { ok: true, value: null })
    assert.deepEqual(normalizeDescription('   \n\t  '), { ok: true, value: null })

    const r = createCommunityReport(makeValidInput({ description: null }))
    assert.equal(r.description, null)
  })

  it('acepta exactamente 500 caracteres y rechaza 501', () => {
    const exact500 = 'a'.repeat(MAX_DESCRIPTION_LENGTH)
    const exact501 = 'a'.repeat(MAX_DESCRIPTION_LENGTH + 1)

    const okReport = createCommunityReport(makeValidInput({ description: exact500 }))
    assert.equal(okReport.description?.length, 500)

    const rejected = validateCommunityReportInput(
      makeValidInput({ description: exact501 }),
    )
    assert.equal(rejected.ok, false)
    assert.throws(() =>
      createCommunityReport(makeValidInput({ description: exact501 })),
    )
  })

  it('rechaza descripciones que no sean texto ni null/undefined', () => {
    for (const bad of [123, true, {}, []]) {
      assert.equal(normalizeDescription(bad).ok, false)
    }
  })
})

describe('Modelo CommunityReport — identificadores y fechas', () => {
  it('genera y valida identificadores UUID y calcula ID corto', () => {
    const generated = generateReportId()
    assert.equal(isValidUuid(generated), true)
    assert.equal(shortReportId(generated).length, 8)
    assert.equal(isValidUuid(VALID_ID), true)

    for (const bad of ['', 'abc-123', '11111111-2222-0333-8444-555555555555', null, 9]) {
      assert.equal(isValidUuid(bad), false)
      assert.equal(
        validateCommunityReportInput(makeValidInput({ id: bad })).ok,
        false,
      )
    }
  })

  it('valida fechas ISO UTC y rechaza fechas imposibles o sin UTC', () => {
    assert.equal(isValidIsoUtc('2026-12-23T20:15:30Z'), true)
    assert.equal(isValidIsoUtc('2026-12-23T20:15:30.123Z'), true)

    const badDates = [
      '',
      '2026-12-23',
      '2026-12-23T20:15:30+05:00',
      '2026-02-30T10:00:00.000Z',
      '2026-13-01T10:00:00.000Z',
      'no-es-fecha',
      null,
      1735000000000,
    ]
    for (const bad of badDates) {
      assert.equal(isValidIsoUtc(bad), false)
      assert.equal(
        validateCommunityReportInput(makeValidInput({ createdAt: bad })).ok,
        false,
      )
    }
  })
})

describe('Modelo CommunityReport — valores reservados', () => {
  it('impone valores controlados por la app aunque la entrada intente sobrescribirlos', () => {
    const report = createCommunityReport(
      makeValidInput({
        schemaVersion: 99,
        source: 'OFFICIAL_AUTHORITY',
        verificationStatus: 'VERIFIED',
        syncStatus: 'SYNCED',
      }),
    )

    assert.equal(report.schemaVersion, SCHEMA_VERSION)
    assert.equal(report.source, REPORT_SOURCE)
    assert.equal(report.verificationStatus, REPORT_VERIFICATION_STATUS)
    assert.equal(report.syncStatus, REPORT_SYNC_STATUS)
  })

  it('validateStoredCommunityReport rechaza registros con campos reservados alterados', () => {
    const base = createCommunityReport(makeValidInput())
    assert.equal(validateStoredCommunityReport(base).ok, true)

    assert.equal(
      validateStoredCommunityReport({ ...base, schemaVersion: 2 }).ok,
      false,
    )
    assert.equal(
      validateStoredCommunityReport({ ...base, source: 'GOVERNMENT' }).ok,
      false,
    )
    assert.equal(
      validateStoredCommunityReport({ ...base, verificationStatus: 'VERIFIED' }).ok,
      false,
    )
    // `SYNCED` es un estado de sincronización válido desde F6; lo que nunca se
    // admite es un estado inventado ni un reporte que llegue verificado.
    assert.equal(
      validateStoredCommunityReport({ ...base, syncStatus: 'SYNCING' }).ok,
      false,
    )
    assert.equal(
      validateStoredCommunityReport({ ...base, syncStatus: 'VERIFIED' }).ok,
      false,
    )
    const synced = validateStoredCommunityReport({ ...base, syncStatus: 'SYNCED' })
    assert.equal(synced.ok, true)
    assert.equal(synced.value.syncStatus, 'SYNCED')
    assert.equal(synced.value.verificationStatus, 'UNVERIFIED')
  })
})

describe('Contrato de persistencia (duplicados, doble envío, recuperación y eliminación)', () => {
  it('rechaza IDs duplicados sin sobrescribir el registro existente', async () => {
    const store = createContractStore()
    const first = createCommunityReport(
      makeValidInput({ id: VALID_ID, description: 'Original' }),
    )
    const duplicate = createCommunityReport(
      makeValidInput({ id: VALID_ID, description: 'Intento de sobrescritura' }),
    )

    await store.add(first)
    await assert.rejects(() => store.add(duplicate), (err) => err.code === 'DUPLICATE_ID')

    const recovered = await store.getById(VALID_ID)
    assert.equal(recovered?.description, 'Original')
  })

  it('bloquea doble envío conservando el mismo ID del borrador', async () => {
    const store = createContractStore()
    const draft = createCommunityReport(makeValidInput({ id: SECOND_ID }))
    let inFlight = false
    let acceptedAttempts = 0

    const submit = async () => {
      if (inFlight) return 'IGNORED'
      inFlight = true
      acceptedAttempts += 1
      try {
        await store.add(draft)
        return 'SAVED'
      } finally {
        inFlight = false
      }
    }

    const [r1, r2] = await Promise.all([submit(), submit()])
    assert.equal(acceptedAttempts, 1)
    assert.deepEqual([r1, r2].sort(), ['IGNORED', 'SAVED'])
    assert.equal((await store.getAll()).length, 1)
  })

  it('recupera registros en orden descendente y permite eliminarlos', async () => {
    const store = createContractStore()
    const older = createCommunityReport(
      makeValidInput({ id: VALID_ID, createdAt: '2026-12-23T10:00:00.000Z' }),
    )
    const newer = createCommunityReport(
      makeValidInput({ id: SECOND_ID, createdAt: '2026-12-23T12:00:00.000Z' }),
    )

    await store.add(older)
    await store.add(newer)

    const all = await store.getAll()
    assert.equal(all.length, 2)
    assert.equal(all[0].id, SECOND_ID)
    assert.equal(all[1].id, VALID_ID)

    await store.delete(SECOND_ID)
    assert.equal(await store.getById(SECOND_ID), null)
    assert.equal((await store.getAll()).length, 1)
  })

  it('no deja registros confirmados ni oculta datos si falla commit o eliminación', async () => {
    const store = createContractStore()
    const r = createCommunityReport(makeValidInput({ id: VALID_ID }))

    store.setFailCommit(true)
    await assert.rejects(() => store.add(r), (err) => err.code === 'WRITE_ERROR')
    assert.equal((await store.getAll()).length, 0)

    store.setFailCommit(false)
    await store.add(r)
    store.setFailDelete(true)
    await assert.rejects(() => store.delete(VALID_ID), (err) => err.code === 'DELETE_ERROR')
    assert.equal((await store.getAll()).length, 1)
  })
})
