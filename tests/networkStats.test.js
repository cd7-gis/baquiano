import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  computePolylineLengthKm,
  computeTerritorialStats,
  haversineDistanceKm,
} from '../src/lib/networkStats.ts'
import { buildAiContext } from '../src/lib/aiContext.ts'

describe('networkStats — cálculos geodésicos y geometrías inválidas', () => {
  it('calcula distancia Haversine conocida (~111.19 km por 1° de latitud)', () => {
    const d = haversineDistanceKm([6.0, -75.6], [7.0, -75.6])
    assert.ok(d > 111.0 && d < 111.4, `Expected ~111.19 km, got ${d}`)
  })

  it('rechaza geometrías nulas, cortas o con coordenadas inválidas sin inventar longitud', () => {
    assert.deepEqual(computePolylineLengthKm([]), { valid: false, lengthKm: 0 })
    assert.deepEqual(computePolylineLengthKm([[6.2, -75.6]]), {
      valid: false,
      lengthKm: 0,
    })
    assert.deepEqual(
      computePolylineLengthKm([
        [6.2, -75.6],
        [NaN, -75.61],
      ]),
      { valid: false, lengthKm: 0 },
    )
    assert.deepEqual(
      computePolylineLengthKm([
        [91, -75.6],
        [6.2, -75.61],
      ]),
      { valid: false, lengthKm: 0 },
    )
  })
})

describe('networkStats — agregación y separación estricta de fuentes', () => {
  it('maneja datasets nulos o vacíos devolviendo null en fuentes ausentes', () => {
    const res = computeTerritorialStats({
      osm: null,
      equipments: null,
      territorial: null,
      communityReportCount: 0,
    })

    assert.equal(res.osmRoads.available, false)
    assert.equal(res.osmRoads.totalWays, 0)
    assert.equal(res.osmRoads.totalLengthKm, 0)
    assert.equal(res.equipments.available, false)
    assert.equal(res.equipments.educationRural, null)
    assert.equal(res.territorialContext.municipalitiesCount, null)
    assert.equal(res.communityReports.total, 0)
  })

  it('calcula conteos, porcentajes y longitudes manteniendo fuentes separadas', () => {
    const res = computeTerritorialStats({
      osm: {
        osmBase: '2026-12-24T00:57:36Z',
        ways: [
          {
            id: 1,
            cls: 'track',
            latlngs: [
              [6.2, -75.6],
              [6.21, -75.6],
            ],
            tags: { name: 'Camino Real', surface: 'unpaved', access: 'yes' },
          },
          {
            id: 2,
            cls: 'path',
            latlngs: [
              [6.21, -75.6],
              [6.22, -75.6],
            ],
            tags: { surface: 'dirt' },
          },
          {
            id: 3,
            cls: 'path',
            latlngs: [[6.22, -75.6]], // geometría inválida
            tags: {},
          },
        ],
      },
      equipments: {
        osmBase: '2026-12-24T04:01:35Z',
        categoryCounts: { education: 637, health: 105, bridge: 732, ford: 71 },
      },
      territorial: {
        municipalities: { features: [{ properties: { code: '05001' } }] },
        comunasCorregimientos: {
          features: [
            { properties: { kind: 'comuna' } },
            { properties: { kind: 'corregimiento' } },
          ],
        },
        barriosVeredas: {
          features: [
            { properties: { subtipo: 1, unitType: 'barrio' } },
            { properties: { subtipo: 1, unitType: 'institutional' } },
            { properties: { subtipo: 2, unitType: 'vereda' } },
            { properties: { subtipo: 2, unitType: 'urban_header' } },
          ],
        },
        hydrography: {
          features: [{ properties: { lengthM: 1500 } }, { properties: { lengthM: -5 } }],
        },
        localRoads: {
          features: [{ properties: { lengthM: 2500 } }],
        },
        educationClassification: {
          totalEducation: 637,
          counts: { rural: 36, urban: 348, unclassified: 253 },
          sanAntonioDePradoCounts: { rural: 8, urban: 0, unclassified: 19 },
        },
      },
      communityReportCount: 4,
    })

    assert.equal(res.osmRoads.totalWays, 3)
    assert.equal(res.osmRoads.validGeometryWays, 2)
    assert.equal(res.osmRoads.invalidGeometryWays, 1)
    assert.ok(res.osmRoads.totalLengthKm > 2.2 && res.osmRoads.totalLengthKm < 2.3)
    assert.equal(res.osmRoads.withNameCount, 1)
    assert.equal(res.osmRoads.withNamePct, 33.3)
    assert.equal(res.osmRoads.withSurfaceCount, 2)
    assert.equal(res.osmRoads.withSurfacePct, 66.7)
    assert.equal(res.osmRoads.withAccessCount, 1)
    assert.equal(res.osmRoads.withAccessPct, 33.3)

    // Equipamientos no se mezclan con vías ni reportes
    assert.equal(res.equipments.educationRural, 36)
    assert.equal(res.equipments.educationUrban, 348)
    assert.equal(res.equipments.educationUnclassified, 253)
    assert.equal(res.equipments.health, 105)
    assert.equal(res.equipments.bridges, 732)
    assert.equal(res.equipments.fords, 71)

    // Contexto territorial ignora valores negativos de lengthM
    assert.equal(res.territorialContext.municipalitiesCount, 1)
    assert.equal(res.territorialContext.comunasCount, 1)
    assert.equal(res.territorialContext.corregimientosCount, 1)
    assert.equal(res.territorialContext.barriosCount, 2)
    assert.equal(res.territorialContext.veredasCount, 2)
    assert.equal(res.territorialContext.barriosOfficialCount, 1)
    assert.equal(res.territorialContext.veredasOfficialCount, 1)
    assert.equal(res.territorialContext.specialUnitsCount, 2)
    assert.equal(res.territorialContext.barriosVeredasTotalCount, 4)
    assert.equal(res.territorialContext.hydrographyLengthKm, 1.5)
    assert.equal(res.territorialContext.localRoadsLengthKm, 2.5)
    assert.equal(res.communityReports.total, 4)

    const pctSum = res.osmRoads.byClass.reduce((acc, row) => acc + row.lengthPct, 0)
    assert.ok(pctSum > 99.8 && pctSum <= 100.1)
  })
})

describe('aiContext — contrato estructurado para futura IA', () => {
  it('genera contexto bilingüe con ámbitos, fuentes, limitaciones y null cuando faltan datos', () => {
    const emptyStats = computeTerritorialStats({
      osm: null,
      equipments: null,
      territorial: null,
      communityReportCount: 0,
    })

    const ctxEn = buildAiContext(emptyStats, 'en', '2026-12-24T15:00:00.000Z')
    assert.equal(ctxEn.schemaVersion, 1)
    assert.equal(ctxEn.locale, 'en')
    assert.ok(ctxEn.guardrails.length >= 6)

    const roadsInd = ctxEn.indicators.find((i) => i.indicatorId === 'osm_roads_count')
    assert.equal(roadsInd?.value, null)
    assert.equal(roadsInd?.classificationStatus, 'UNAVAILABLE')
    assert.equal(roadsInd?.dataCoverage, 'UNAVAILABLE')

    const reportsInd = ctxEn.indicators.find(
      (i) => i.indicatorId === 'community_reports_local_count',
    )
    assert.equal(reportsInd?.value, 0)
    assert.equal(reportsInd?.classificationStatus, 'COMMUNITY_UNVERIFIED_LOCAL')
    assert.equal(reportsInd?.dataCoverage, 'DEVICE_LOCAL_ONLY')
  })
})
