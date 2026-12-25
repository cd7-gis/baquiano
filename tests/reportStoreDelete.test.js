import { describe, it, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let server
let store
let env

before(async () => {
  server = await createServer({
    logLevel: 'error',
    server: { middlewareMode: true },
    appType: 'custom',
  })
  store = await server.ssrLoadModule('/src/lib/reportStore.ts')
})

after(async () => {
  await server.close()
})

beforeEach(() => {
  store.closeReportStore()
  env = createFakeEnvironment()
  globalThis.indexedDB = env.factory
})

afterEach(() => {
  store.closeReportStore()
  delete globalThis.indexedDB
})

class FakeRequest {
  constructor(tx) {
    this.tx = tx
    this.result = undefined
    this.error = null
    this.onsuccess = null
    this.onerror = null
  }

  _succeed(result) {
    this.result = result
    queueMicrotask(() => {
      try {
        this.onsuccess?.({ target: this })
      } catch {
        
      }
      this.tx._decrement()
    })
  }

  _fail(error) {
    this.error = error
    queueMicrotask(() => {
      try {
        this.onerror?.({ target: this, error })
      } catch {
        
      }
      this.tx._abort(error)
    })
  }
}

class FakeStore {
  constructor(tx, name) {
    this.tx = tx
    this.name = name
    this.keyPath = tx.db.stores.get(name).keyPath
  }

  _records() {
    return this.tx.data.get(this.name)
  }

  _key(value) {
    return value?.[this.keyPath]
  }

  add(value) {
    const key = this._key(value)
    if (key === undefined) {
      throw Object.assign(new Error('DataError'), { name: 'DataError' })
    }

    const records = this._records()
    if (records.has(key)) {
      const error = Object.assign(new Error('ConstraintError'), { name: 'ConstraintError' })
      queueMicrotask(() => {
        try {
          this.onerror?.({ target: this, error })
        } catch {
          
        }
        this.tx._abort(error)
      })
      return this
    }

    records.set(key, value)
    queueMicrotask(() => {
      try {
        this.onsuccess?.({ target: this, result: key })
      } catch {
        
      }
      this.tx._decrement()
    })
    return this
  }

  get(key) {
    this.tx._increment()
    const value = this._records().get(key)
    queueMicrotask(() => {
      this.result = value
      try {
        this.onsuccess?.({ target: this, result: value })
      } catch {
        
      }
      this.tx._decrement()
    })
    return this
  }

  getAll() {
    this.tx._increment()
    const value = [...this._records().values()]
    queueMicrotask(() => {
      this.result = value
      try {
        this.onsuccess?.({ target: this, result: value })
      } catch {
        
      }
      this.tx._decrement()
    })
    return this
  }

  delete(key) {
    if (this.tx.db.failNextDelete?.has(this.name)) {
      throw Object.assign(new Error('Simulated delete failure'), {
        name: 'QuotaExceededError',
      })
    }

    this.tx._increment()
    this._records().delete(key)
    queueMicrotask(() => {
      try {
        this.onsuccess?.({ target: this, result: undefined })
      } catch {
        
      }
      this.tx._decrement()
    })
    return this
  }

  put(value) {
    const key = this._key(value)
    if (key === undefined) {
      throw Object.assign(new Error('DataError'), { name: 'DataError' })
    }

    this.tx._increment()
    this._records().set(key, value)
    queueMicrotask(() => {
      try {
        this.onsuccess?.({ target: this, result: key })
      } catch {
        
      }
      this.tx._decrement()
    })
    return this
  }
}

class FakeTransaction {
  constructor(db, names, mode) {
    this.db = db
    this.names = new Set(Array.isArray(names) ? names : [names])
    this.mode = mode
    this.data = new Map()
    this.snapshots = new Map()

    for (const name of this.names) {
      const store = db.stores.get(name)
      if (!store) throw new Error(`NotFoundError: ${name}`)
      this.data.set(name, store.data)
      this.snapshots.set(name, new Map(store.data))
    }

    this._pending = 0
    this._settled = false
    this.error = null
  }

  objectStore(name) {
    if (!this.names.has(name)) {
      throw Object.assign(new Error(`Store not in transaction: ${name}`), {
        name: 'TransactionInactiveError',
      })
    }
    return new FakeStore(this, name)
  }

  _increment() {
    this._pending += 1
  }

  _decrement() {
    this._pending = Math.max(0, this._pending - 1)
    if (this._pending === 0 && !this._settled) this._complete()
  }

  _complete() {
    this._settled = true
    queueMicrotask(() => {
      try {
        this.oncomplete?.({ target: this })
      } catch {
        
      }
    })
  }

  _restore() {
    for (const [name, snapshot] of this.snapshots) {
      const records = this.data.get(name)
      records.clear()
      for (const [key, value] of snapshot) records.set(key, value)
    }
  }

  _abort(error) {
    if (this._settled) return
    this._settled = true
    this.error = error
    this._restore()
    queueMicrotask(() => {
      try {
        this.onerror?.({ target: this, error })
      } catch {
        
      }
      try {
        this.onabort?.({ target: this, error })
      } catch {
        
      }
    })
  }

  abort() {
    if (this._settled) return
    this._settled = true
    this.error = new Error('AbortError')
    this._restore()
    queueMicrotask(() => {
      try {
        this.onabort?.({ target: this, error: this.error })
      } catch {
        
      }
    })
  }
}

function createFakeEnvironment() {
  const stores = new Map([
    ['community_reports', { keyPath: 'id', data: new Map() }],
    ['report_media', { keyPath: 'reportId', data: new Map() }],
  ])

  const db = {
    name: 'baquiano',
    version: 2,
    stores,
    failNextDelete: new Set(),
    objectStoreNames: {
      contains: (name) => stores.has(name),
    },
    createObjectStore(name, options) {
      stores.set(name, { keyPath: options?.keyPath, data: new Map() })
      return { keyPath: options?.keyPath }
    },
    transaction(names, mode) {
      return new FakeTransaction(db, names, mode)
    },
    close() {},
  }

  const factory = {
    open() {
      const request = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      }
      queueMicrotask(() => {
        request.onsuccess?.({ target: request })
      })
      return request
    },
  }

  return { db, stores, factory }
}

function makeReport(overrides = {}) {
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    type: 'ROAD_DAMAGE',
    description: null,
    latitude: 6.2442,
    longitude: -75.5812,
    createdAt: new Date().toISOString(),
    source: 'COMMUNITY_REPORT',
    verificationStatus: 'UNVERIFIED',
    syncStatus: 'PENDING_LOCAL',
    ...overrides,
  }
}

function makeMedia() {
  const bytes = new TextEncoder().encode('fake-jpeg-bytes')
  return {
    blob: new Blob([bytes], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    size: bytes.length,
    width: 10,
    height: 10,
    capturedAt: new Date().toISOString(),
  }
}

async function seedWithMedia() {
  const report = makeReport()
  await store.createReportWithMedia(report, makeMedia())
  return report
}

async function seedPlain() {
  const report = makeReport()
  await store.createReport(report)
  return report
}

async function ids() {
  return (await store.getAllReports()).map((report) => report.id)
}

describe('F3G-2 deleteReport', () => {
  it('elimina conjuntamente el reporte y su fotografía', async () => {
    const report = await seedWithMedia()
    const other = await seedPlain()

    await store.deleteReport(report.id)

    assert.equal(await store.getReportMedia(report.id), null)
    assert.deepEqual(await ids(), [other.id])
  })

  it('elimina un reporte sin fotografía y conserva los demás', async () => {
    const withPhoto = await seedWithMedia()
    const plain = await seedPlain()

    await store.deleteReport(plain.id)

    assert.deepEqual(await ids(), [withPhoto.id])
    assert.ok(await store.getReportMedia(withPhoto.id))
  })

  it('conserva reportes y fotografías no afectados', async () => {
    const a = await seedWithMedia()
    const b = await seedWithMedia()
    const c = await seedPlain()

    await store.deleteReport(a.id)

    const remaining = new Set(await ids())
    assert.deepEqual([...remaining].sort(), [b.id, c.id].sort())
    assert.ok(await store.getReportMedia(b.id))
    assert.equal(await store.getReportMedia(a.id), null)
  })

  it('haz rollback si falla la eliminación de la fotografía', async () => {
    const report = await seedWithMedia()
    env.db.failNextDelete.add('report_media')

    await assert.rejects(() => store.deleteReport(report.id), (error) => {
      assert.equal(error.code, 'DELETE_ERROR')
      return true
    })

    assert.deepEqual(await ids(), [report.id])
    assert.ok(await store.getReportMedia(report.id))
  })
})
