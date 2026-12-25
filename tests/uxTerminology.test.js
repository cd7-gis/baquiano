import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { es } from '../src/i18n/es.ts'
import { en } from '../src/i18n/en.ts'
import { EQUIPMENT_PALETTE } from '../src/lib/cartography.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

describe('UX terminology, guide, glossary & ES/EN parity', () => {
  it('1. ES and EN dictionaries have exact key parity and zero empty values', () => {
    const esKeys = Object.keys(es)
    const enKeys = Object.keys(en)
    const esSet = new Set(esKeys)
    const enSet = new Set(enKeys)

    const missingInEn = esKeys.filter((k) => !enSet.has(k))
    const extraInEn = enKeys.filter((k) => !esSet.has(k))
    const emptyEs = esKeys.filter((k) => String(es[k]).trim() === '')
    const emptyEn = enKeys.filter((k) => String(en[k]).trim() === '')

    assert.deepEqual(missingInEn, [], `Missing keys in EN: ${missingInEn.join(', ')}`)
    assert.deepEqual(extraInEn, [], `Extra keys in EN: ${extraInEn.join(', ')}`)
    assert.deepEqual(emptyEs, [], `Empty ES values: ${emptyEs.join(', ')}`)
    assert.deepEqual(emptyEn, [], `Empty EN values: ${emptyEn.join(', ')}`)
  })

  it('2. Guide has 8 numbered steps in ES and EN', () => {
    for (let i = 1; i <= 8; i++) {
      const titleKey = `help.guide.step${i}.title`
      const bodyKey = `help.guide.step${i}.body`
      assert.ok(es[titleKey]?.startsWith(`${i}.`), `ES ${titleKey} should start with ${i}.`)
      assert.ok(en[titleKey]?.startsWith(`${i}.`), `EN ${titleKey} should start with ${i}.`)
      assert.ok(es[bodyKey]?.length > 10, `ES ${bodyKey} should be non-trivial`)
      assert.ok(en[bodyKey]?.length > 10, `EN ${bodyKey} should be non-trivial`)
    }
  })

  it('3. Glossary has 23 terms with definitions in ES and EN', () => {
    for (let i = 1; i <= 23; i++) {
      const nameKey = `glossary.term${i}.name`
      const defKey = `glossary.term${i}.def`
      assert.ok(es[nameKey]?.length > 0, `Missing ES ${nameKey}`)
      assert.ok(en[nameKey]?.length > 0, `Missing EN ${nameKey}`)
      assert.ok(es[defKey]?.length > 10, `Missing ES ${defKey}`)
      assert.ok(en[defKey]?.length > 10, `Missing EN ${defKey}`)
    }
  })

  it('4. Community-friendly labels replace technical jargon and distinguish stepping stones', () => {
    assert.equal(es['equip.ford.label'], 'Pasos de agua')
    assert.equal(en['equip.ford.label'], 'Water crossings')
    assert.equal(es['popup.equip.subtype.ford'], 'Paso de agua')
    assert.equal(en['popup.equip.subtype.ford'], 'Water crossing')
    assert.equal(es['popup.equip.subtype.steppingStones'], 'Paso de piedras')
    assert.equal(en['popup.equip.subtype.steppingStones'], 'Stepping stones')
    assert.equal(es['terr.hydrography.label'], 'Ríos y quebradas')
    assert.equal(en['terr.hydrography.label'], 'Rivers and streams')
    assert.equal(es['terr.localRoads.label'], 'Calles y vías locales')
    assert.equal(en['terr.localRoads.label'], 'Local streets and roads')
    assert.equal(es['highway.bridleway.label'], 'Camino de bestias')
    assert.ok(es['safety.notice'].includes('verifica las condiciones del camino con tu comunidad'))
    assert.ok(en['safety.notice'].includes('check road and path conditions with your community'))
  })

  it('5. Expanded D1-A education & equipment counts are consistent, municipal-separated, and deduplicated', () => {
    const equipPath = path.join(ROOT, 'public', 'data', 'sap-equipments.json')
    const eduPath = path.join(ROOT, 'public', 'data', 'territorial', 'education-classified.json')
    const equip = JSON.parse(fs.readFileSync(equipPath, 'utf8'))
    const edu = JSON.parse(fs.readFileSync(eduPath, 'utf8'))

    assert.equal(edu.totalEducation, 1411)
    assert.equal(edu.counts.rural, 69)
    assert.equal(edu.counts.urban, 849)
    assert.equal(edu.counts.unclassified, 493)
    assert.deepEqual(edu.medellinCounts, { total: 975, rural: 69, urban: 849, unclassified: 57 })
    assert.equal(edu.outsideMedellinCount, 436)
    assert.equal(equip.missingGeometryKeys.length, 4)

    const allRecs = Object.values(edu.records)
    assert.equal(allRecs.length, 1411)
    assert.equal(allRecs.every((r) => typeof r.withinMedellin === 'boolean'), true)
    assert.equal(allRecs.filter((r) => r.withinMedellin).length, 975)
    assert.equal(allRecs.filter((r) => !r.withinMedellin).length, 436)

    assert.deepEqual(edu.sanAntonioDePradoCounts, { rural: 8, urban: 0, unclassified: 19 })
    assert.equal(equip.categoryCounts.education, 1411)
    assert.equal(equip.categoryCounts.health, 105)
    assert.equal(equip.categoryCounts.bridge, 732)
    assert.equal(equip.categoryCounts.ford, 71)

    const keys = new Set(equip.items.map((i) => `${i.osmType}/${i.id}`))
    assert.equal(keys.size, equip.items.length)

    assert.equal(
      es['panel.coverageEduDate'],
      'La capa educativa corresponde a OpenStreetMap con datos de referencia del 18-12-2026.',
    )
    assert.equal(
      en['panel.coverageEduDate'],
      'The educational layer corresponds to OpenStreetMap data as of 2026-12-18.',
    )
    assert.equal(
      es['panel.coverageMissingGeom'],
      'Cuatro relaciones educativas de OpenStreetMap no pudieron representarse por falta de geometría utilizable.',
    )
    assert.equal(
      en['panel.coverageMissingGeom'],
      'Four educational OpenStreetMap relations could not be displayed because usable geometry was unavailable.',
    )

    const fordItems = equip.items.filter((i) => i.categories.includes('ford'))
    const steppingStones = fordItems.filter((i) => i.subtype === 'ford=stepping_stones')
    assert.equal(fordItems.length, 71)
    assert.equal(steppingStones.length, 1)
  })

  it('6. F3F: urban education uses non-road indigo, and analysis removes fake AI label', () => {
    assert.equal(EQUIPMENT_PALETTE.educationUrban.fill, '#4f46e5')
    assert.equal(es['stats.methodologyTitle'], 'Metodología de los cálculos')
    assert.equal(en['stats.methodologyTitle'], 'Calculation methodology')
    assert.equal(/\bIA\b/.test(es['stats.methodologyTitle']), false)
    assert.equal(/\bAI\b/.test(en['stats.methodologyTitle']), false)
  })
})
