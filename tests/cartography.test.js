import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CARTOGRAPHY_STYLES,
  EQUIPMENT_PALETTE,
  OSM_HIGHWAY_COLORS,
  TECHNICAL_AREA_STYLES,
  getTerritorialStyle,
  summarizeExcludedHydrography,
} from '../src/lib/cartography.ts'
import { CLASS_STYLES, HIGHWAY_ORDER } from '../src/lib/classify.ts'
import { clusterPointsByZoom, getClusterCellSizeDeg } from '../src/lib/markerCluster.ts'

describe('cartography — polígonos administrativos (familia neutra gris)', () => {
  it('1 y 2. Polygon y MultiPolygon municipal usan contorno gris #64748b y fillOpacity <= 0.05', () => {
    for (const geomType of ['Polygon', 'MultiPolygon']) {
      const res = getTerritorialStyle('municipalities', geomType, { isMedellin: true })
      assert.equal(res.renderMode, 'path')
      assert.equal(res.style.color, '#64748b')
      assert.equal(res.style.weight, 2)
      assert.ok(res.style.fillOpacity <= 0.05)
      assert.equal(res.style.fillColor, '#64748b')
    }
  })

  it('comunas y corregimientos usan gris #475569 sin relleno y patrones diferenciados', () => {
    const com = getTerritorialStyle('comunas', 'Polygon', {})
    const cor = getTerritorialStyle('corregimientos', 'MultiPolygon', {})
    assert.equal(com.renderMode, 'path')
    assert.equal(cor.renderMode, 'path')
    assert.equal(com.style.color, '#475569')
    assert.equal(cor.style.color, '#475569')
    assert.equal(com.style.fill, false)
    assert.equal(cor.style.fill, false)
    assert.equal(com.style.fillOpacity, 0)
    assert.equal(cor.style.fillOpacity, 0)
    assert.notEqual(com.style.dashArray, cor.style.dashArray)
  })

  it('3 y 4. Barrios y veredas usan gris #94a3b8 sin relleno y patrones diferenciados', () => {
    const barrio = getTerritorialStyle('barrios', 'Polygon', { unitType: 'barrio' })
    const vereda = getTerritorialStyle('veredas', 'MultiPolygon', { unitType: 'vereda' })
    assert.equal(barrio.renderMode, 'path')
    assert.equal(vereda.renderMode, 'path')
    assert.equal(barrio.style.color, '#94a3b8')
    assert.equal(vereda.style.color, '#94a3b8')
    assert.equal(barrio.style.fill, false)
    assert.equal(vereda.style.fill, false)
    assert.equal(barrio.style.fillOpacity, 0)
    assert.equal(vereda.style.fillOpacity, 0)
    assert.equal(barrio.style.dashArray, '2 4')
    assert.equal(vereda.style.dashArray, '4 4')
  })
})

describe('cartography — red hídrica (única familia azul) y malla vial', () => {
  it('5 y 6. LineString y MultiLineString hidrográficas nunca llevan fill y respetan jerarquía real', () => {
    const primary = getTerritorialStyle('hydrography', 'LineString', {
      hierarchy: 'primary',
      hierarchyLabel: 'Drenajes y corredores principales',
    })
    assert.equal(primary.renderMode, 'path')
    assert.equal(primary.category, 'hydrography_primary')
    assert.equal(primary.style.color, '#0369a1')
    assert.equal(primary.style.weight, 3)
    assert.equal(primary.style.fill, false)
    assert.equal(primary.style.fillOpacity, 0)

    const secondary = getTerritorialStyle('hydrography', 'MultiLineString', {
      hierarchy: 'secondary',
      hierarchyLabel: 'Drenajes y corredores secundarios',
    })
    assert.equal(secondary.renderMode, 'path')
    assert.equal(secondary.category, 'hydrography_secondary')
    assert.equal(secondary.style.color, '#0284c7')
    assert.equal(secondary.style.weight, 1.5)
    assert.equal(secondary.style.fill, false)
    assert.equal(secondary.style.fillOpacity, 0)

    const missingAttr = getTerritorialStyle('hydrography', 'LineString', {})
    assert.equal(missingAttr.renderMode, 'path')
    assert.equal(missingAttr.category, 'hydrography_unclassified_line')
    assert.equal(missingAttr.style.fill, false)
    assert.equal(missingAttr.style.fillOpacity, 0)
  })

  it('7 y 8. Polygon y MultiPolygon hidrográficos sin clasificar no reciben estilo de río y se omiten', () => {
    for (const geomType of ['Polygon', 'MultiPolygon']) {
      const unclassified = getTerritorialStyle('hydrography', geomType, { name: 'Área sin tipo' })
      assert.equal(unclassified.renderMode, 'omit')
      assert.equal(unclassified.reason, 'UNCLASSIFIED_HYDROGRAPHY_POLYGON')
    }

    const confirmedWater = getTerritorialStyle('hydrography', 'Polygon', { natural: 'water' })
    assert.equal(confirmedWater.renderMode, 'path')
    assert.equal(confirmedWater.category, 'hydrography_water_body')
    assert.equal(confirmedWater.style.fillColor, '#38bdf8')

    const summary = summarizeExcludedHydrography([
      { geometry: { type: 'LineString' }, properties: { hierarchy: 'primary' } },
      { geometry: { type: 'Polygon' }, properties: { nombre: 'Sin clase' } },
      { geometry: { type: 'MultiPolygon' }, properties: { nombre: 'Otro', codigo: 'X' } },
    ])
    assert.equal(summary.excludedCount, 2)
    assert.deepEqual(summary.observedAttributes, ['codigo', 'nombre'])
  })

  it('9 y 10. LineString y MultiLineString viales nunca tienen relleno y diferencian estado proyectado', () => {
    const existing = getTerritorialStyle('localRoads', 'LineString', { status: 'Existente' })
    assert.equal(existing.renderMode, 'path')
    assert.equal(existing.style.color, '#f59e0b')
    assert.equal(existing.style.weight, 1)
    assert.equal(existing.style.fill, false)
    assert.equal(existing.style.fillOpacity, 0)
    assert.equal(existing.style.dashArray, undefined)

    const projected = getTerritorialStyle('localRoads', 'MultiLineString', { status: 'Proyectado' })
    assert.equal(projected.renderMode, 'path')
    assert.equal(projected.style.fill, false)
    assert.equal(projected.style.fillOpacity, 0)
    assert.equal(projected.style.dashArray, '6 4')
  })
})

describe('cartography — coherencia cromática sin colisiones y entradas desconocidas', () => {
  it('caminos OSM usan familia terrosa sin azules ni verdes y coinciden con CLASS_STYLES', () => {
    const hydroColors = new Set([
      CARTOGRAPHY_STYLES.hydrographyPrimary.color,
      CARTOGRAPHY_STYLES.hydrographySecondary.color,
      CARTOGRAPHY_STYLES.hydrographyWaterBodyPolygon.fillColor,
    ])
    for (const cls of HIGHWAY_ORDER) {
      assert.equal(CLASS_STYLES[cls].color, OSM_HIGHWAY_COLORS[cls])
      assert.equal(hydroColors.has(CLASS_STYLES[cls].color), false)
    }

    // Equipamientos no reutilizan azul hidrográfico ni turquesa en El Salado
    const equipFills = Object.values(EQUIPMENT_PALETTE).map((e) => e.fill)
    for (const c of equipFills) {
      assert.equal(hydroColors.has(c), false)
    }
    assert.notEqual(TECHNICAL_AREA_STYLES.elSaladoPilot.color, EQUIPMENT_PALETTE.ford.fill)
  })

  it('11–14. Puntos y entradas desconocidas cumplen reglas estrictas', () => {
    for (const geomType of ['Point', 'MultiPoint']) {
      const pt = getTerritorialStyle('hydrography', geomType, {})
      assert.equal(pt.renderMode, 'point')
      assert.ok(pt.pointStyle.radius > 0)
    }

    assert.equal(
      getTerritorialStyle('barrios', 'GeometryCollection', { unitType: 'barrio' }).renderMode,
      'omit',
    )
    assert.equal(getTerritorialStyle('barrios', null, { unitType: 'barrio' }).renderMode, 'omit')
    assert.equal(getTerritorialStyle('unknown_layer', 'Polygon', {}).renderMode, 'omit')
    assert.equal(getTerritorialStyle('barrios', 'Polygon', {}).renderMode, 'omit')
  })
})

describe('markerCluster — agrupación determinista dependiente del zoom', () => {
  it('conserva exactamente el conteo total en todos los niveles de zoom y separa al acercar', () => {
    const sample = [
      { id: '1', lat: 6.2401, lon: -75.5701, bucket: 'education_urban', payload: null },
      { id: '2', lat: 6.2403, lon: -75.5702, bucket: 'education_urban', payload: null },
      { id: '3', lat: 6.2404, lon: -75.5704, bucket: 'health', payload: null },
      { id: '4', lat: 6.191, lon: -75.661, bucket: 'education_rural', payload: null },
      { id: '5', lat: 6.215, lon: -75.652, bucket: 'ford', payload: null },
    ]

    for (const zoom of [10, 12, 13, 14, 15, 16, 18]) {
      const nodes = clusterPointsByZoom(sample, zoom)
      const total = nodes.reduce((acc, n) => acc + (n.kind === 'cluster' ? n.count : 1), 0)
      assert.equal(total, sample.length, `Count mismatch at zoom ${zoom}`)
    }

    // En zoom 13 los 3 puntos urbanos cercanos se agrupan
    const z13 = clusterPointsByZoom(sample, 13)
    const clustersZ13 = z13.filter((n) => n.kind === 'cluster')
    assert.equal(clustersZ13.length, 1)
    assert.equal(clustersZ13[0].count, 3)
    assert.equal(clustersZ13[0].isMixed, true)
    assert.equal(clustersZ13[0].composition.education_urban, 2)
    assert.equal(clustersZ13[0].composition.health, 1)

    // En zoom >= 15 todos se muestran individualmente
    assert.equal(getClusterCellSizeDeg(15), 0)
    assert.equal(getClusterCellSizeDeg(16), 0)
    const z16 = clusterPointsByZoom(sample, 16)
    assert.equal(z16.every((n) => n.kind === 'single'), true)
    assert.equal(z16.length, sample.length)
  })
})
