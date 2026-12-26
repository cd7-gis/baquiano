import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_INPUT_PHOTO_BYTES,
  MAX_STORED_PHOTO_BYTES,
  validatePhotoFile,
} from '../src/lib/reportMedia.ts'

describe('F3G-2 — validación de evidencia fotográfica', () => {
  it('acepta JPEG, PNG y WebP dentro del límite de entrada', () => {
    for (const type of ALLOWED_PHOTO_MIME_TYPES) {
      assert.equal(validatePhotoFile({ type, size: 1024 }), null)
    }
    assert.ok(MAX_STORED_PHOTO_BYTES < MAX_INPUT_PHOTO_BYTES)
  })

  it('rechaza MIME no admitido y archivos demasiado grandes', () => {
    assert.match(validatePhotoFile({ type: 'application/pdf', size: 1024 }) ?? '', /JPEG/)
    assert.match(
      validatePhotoFile({ type: 'image/jpeg', size: MAX_INPUT_PHOTO_BYTES + 1 }) ?? '',
      /superar/,
    )
  })

  it('mantiene la migración aditiva en IndexedDB v3 con stores separados (reportes, medios, tombstones)', () => {
    const source = readFileSync(new URL('../src/lib/reportStore.ts', import.meta.url), 'utf8')
    assert.match(source, /DB_VERSION = 3/)
    assert.match(source, /MEDIA_STORE_NAME = 'report_media'/)
    assert.match(source, /TOMBSTONE_STORE_NAME = 'deleted_reports'/)
    assert.match(source, /createObjectStore\(MEDIA_STORE_NAME/)
    assert.match(source, /createObjectStore\(TOMBSTONE_STORE_NAME/)
  })
})
