import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { type CommunityReport, type ReportType, type AnimalContext } from '../domain/communityReport'
import { useI18n, type TranslationParams } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'
import {
  TECHNICAL_AREA_STYLES,
  getTerritorialStyle,
} from '../lib/cartography'
import {
  clusterPointsByZoom,
  type ClusterablePoint,
  type SemanticEquipmentBucket,
} from '../lib/markerCluster'
import { CLASS_STYLES, type HighwayClass } from '../lib/classify'
import { isSynced } from '../lib/reportSync'
import {
  EQUIPMENT_CATEGORIES,
  EXPLORATORY_AOI_BOUNDS,
  SHOWN_TAGS,
  type DemoFeature,
  type EducationClassificationRecord,
  type EducationZone,
  type EquipmentCategory,
  type EquipmentDataset,
  type EquipmentFeature,
  type OsmDataset,
  type OsmWay,
  type TerritorialBundle,
  type TerritorialLayerId,
} from '../lib/loadData'
import type { SelectedLocation } from './ReportForm'

export type BaseLayer = 'osm' | 'dark'

/**
 * Segunda capa independiente: área piloto provisional definida técnicamente.
 * NO sustituye, elimina ni modifica el AOI exploratorio existente.
 */
export const PROVISIONAL_PILOT_AOI = {
  id: 'provisional_technical_pilot',
  south: 6.18,
  west: -75.72,
  north: 6.28,
  east: -75.58,
} as const

const HIGHWAY_LABEL_KEYS: Record<HighwayClass, TranslationKey> = {
  track: 'highway.track.label',
  path: 'highway.path.label',
  bridleway: 'highway.bridleway.label',
  unclassified: 'highway.unclassified.label',
  footway: 'highway.footway.label',
  steps: 'highway.steps.label',
}

const REPORT_TYPE_KEYS: Record<ReportType, TranslationKey> = {
  LANDSLIDE: 'reportType.LANDSLIDE',
  FALLEN_TREE: 'reportType.FALLEN_TREE',
  FLOODING: 'reportType.FLOODING',
  DAMAGED_BRIDGE: 'reportType.DAMAGED_BRIDGE',
  BLOCKED_PATH: 'reportType.BLOCKED_PATH',
  ROAD_DAMAGE: 'reportType.ROAD_DAMAGE',
  ANIMAL_ON_PATH: 'reportType.ANIMAL_ON_PATH',
  OTHER: 'reportType.OTHER',
}

const ANIMAL_CONTEXT_KEYS: Record<AnimalContext, TranslationKey> = {
  LOOSE_ANIMAL: 'animalContext.LOOSE_ANIMAL',
  RISK_BEHAVIOR: 'animalContext.RISK_BEHAVIOR',
  TEMPORARY_CROSSING: 'animalContext.TEMPORARY_CROSSING',
  OTHER: 'animalContext.OTHER',
}

type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string

function localizedExampleText(
  f: DemoFeature,
  t: TranslateFn,
): { name: string; note: string } {
  if (f.name === 'Tramo sintetico A') {
    return { name: t('popup.example.nameA'), note: t('popup.example.noteDefault') }
  }
  if (f.name === 'Tramo sintetico B') {
    return { name: t('popup.example.nameB'), note: t('popup.example.noteDefault') }
  }
  if (f.name === 'Tramo sintetico C (bloqueado)') {
    return { name: t('popup.example.nameC'), note: t('popup.example.noteBlocked') }
  }
  return { name: f.name, note: f.note }
}

export const PROVISIONAL_PILOT_BOUNDS: [[number, number], [number, number]] = [
  [PROVISIONAL_PILOT_AOI.south, PROVISIONAL_PILOT_AOI.west],
  [PROVISIONAL_PILOT_AOI.north, PROVISIONAL_PILOT_AOI.east],
]

export interface ReportFocusRequest {
  id: string
  nonce: number
}

interface Props {
  osm: OsmDataset | null
  equipments: EquipmentDataset | null
  territorial: TerritorialBundle
  demo: DemoFeature[]
  reports: CommunityReport[]
  visible: Record<HighwayClass, boolean>
  equipmentVisible: Record<EquipmentCategory, boolean>
  educationZoneVisible: Record<EducationZone, boolean>
  showNeighborEducation?: boolean
  territorialVisible: Record<TerritorialLayerId, boolean>
  showDemo: boolean
  showPilotAoi: boolean
  showExploratoryAoi?: boolean
  showReports: boolean
  reportMediaUrls?: Record<string, string>
  selectingLocation: boolean
  provisionalLocation: SelectedLocation | null
  focusRequest: ReportFocusRequest | null
  isOnline: boolean
  /** Indica si la app tiene backend de sincronización configurado. */
  syncAvailable?: boolean
  baseLayer: BaseLayer
  onSelectLocation: (location: SelectedLocation) => void
  onToggleBaseLayer: () => void
  onTileLoad: () => void
  onTileError: () => void
}

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION = '© OpenStreetMap contributors'

const LAYERS_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>'

/** Las etiquetas de OSM son contenido generado por personas: se escapan siempre. */
function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

function popupHtml(way: OsmWay, t: TranslateFn): string {
  const rows = SHOWN_TAGS.filter((k) => k !== 'highway')
    .map((k) => {
      const v = way.tags[k]
      const value = v
        ? esc(v)
        : `<span class="p-missing">${esc(t('popup.osm.missing'))}</span>`
      return `<tr><th>${k}</th><td>${value}</td></tr>`
    })
    .join('')

  return `
    <div class="popup">
      <div class="popup-title">${esc(t(HIGHWAY_LABEL_KEYS[way.cls]))}</div>
      <div class="popup-id">${esc(t('popup.osm.id', { id: way.id }))}</div>
      <table class="popup-table">${rows}</table>
      <div class="popup-warn">
        <strong>${esc(t('popup.osm.warningTitle'))}</strong>
        ${esc(t('popup.osm.warningBody'))}
      </div>
    </div>`
}

function demoPopupHtml(f: DemoFeature, t: TranslateFn): string {
  const localized = localizedExampleText(f, t)
  return `
    <div class="popup">
      <div class="popup-title popup-demo">${esc(t('popup.example.title'))}</div>
      <div class="popup-id">${esc(localized.name)}</div>
      <div class="popup-warn">
        ${esc(localized.note)}
        <br />${esc(t('popup.example.notOsm'))}
      </div>
    </div>`
}

function pilotPopupHtml(t: TranslateFn): string {
  return `
    <div class="popup">
      <div class="popup-title popup-pilot">${esc(t('panel.layerPilotName'))}</div>
      <div class="popup-id">${esc(t('popup.pilot.id', { id: PROVISIONAL_PILOT_AOI.id }))}</div>
      <table class="popup-table">
        <tr><th>${esc(t('popup.pilot.provenanceLabel'))}</th><td>${esc(t('popup.pilot.provenanceValue'))}</td></tr>
        <tr><th>${esc(t('popup.pilot.boundsLabel'))}</th><td>${esc(
          t('popup.pilot.boundsValue', {
            south: PROVISIONAL_PILOT_AOI.south,
            west: PROVISIONAL_PILOT_AOI.west,
            north: PROVISIONAL_PILOT_AOI.north,
            east: PROVISIONAL_PILOT_AOI.east,
          }),
        )}</td></tr>
      </table>
      <div class="popup-warn">
        ${esc(t('popup.pilot.warning'))}
      </div>
    </div>`
}

function reportPopupHtml(
  report: CommunityReport,
  t: TranslateFn,
  formatDate: (iso: string) => string,
  syncAvailable: boolean,
  photoUrl?: string,
): string {
  const desc = report.description
    ? esc(report.description)
    : `<span class="p-missing">${esc(t('popup.report.noDesc'))}</span>`
  const synced = isSynced(report)

  const animalRows = report.type === 'ANIMAL_ON_PATH'
    ? `<tr><th>${esc(t('popup.report.animalContextLabel'))}</th><td>${esc(report.animalContext ? t(ANIMAL_CONTEXT_KEYS[report.animalContext]) : t('animalContext.unspecified'))}</td></tr>
       <tr><th>${esc(t('popup.report.animalKindLabel'))}</th><td>${report.animalKind ? esc(report.animalKind) : `<span class="p-missing">${esc(t('popup.report.noAnimalKind'))}</span>`}</td></tr>`
    : ''

  return `
    <div class="popup">
      <div class="popup-title popup-report">${esc(t(REPORT_TYPE_KEYS[report.type]))}</div>
      <table class="popup-table">
        <tr><th>${esc(t('popup.report.dateLabel'))}</th><td>${esc(formatDate(report.createdAt))}</td></tr>
        <tr><th>${esc(t('popup.report.descLabel'))}</th><td>${desc}</td></tr>
        ${animalRows}
        ${photoUrl ? `<tr><th>${esc(t('popup.report.photoLabel'))}</th><td><img class="report-popup-photo" src="${esc(photoUrl)}" alt="${esc(t('popup.report.photoAlt'))}" /></td></tr>` : ''}
        <tr><th>${esc(t('popup.report.syncLabel'))}</th><td>${esc(
          synced
            ? t('sync.statusSynced')
            : syncAvailable
              ? t('sync.statusPendingLocal')
              : t('popup.report.stateValue'),
        )}</td></tr>
      </table>
      <div class="popup-warn">
        <strong>${esc(t('popup.report.warningTitle'))}</strong>
        ${esc(synced ? t('popup.report.warningBodySynced') : t('popup.report.warningBody'))}
      </div>
    </div>`
}

function createReportDivIcon(type: ReportType, typeLabel: string): L.DivIcon {
  const isAnimal = type === 'ANIMAL_ON_PATH'
  const symbol = isAnimal ? '🐾' : '!'
  return L.divIcon({
    className: 'baquiano-report-marker-wrap',
    html: `<span class="baquiano-report-marker${isAnimal ? ' is-animal' : ''}" aria-label="${esc(typeLabel)}">${symbol}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  })
}

function createProvisionalDivIcon(ariaLabel: string): L.DivIcon {
  return L.divIcon({
    className: 'baquiano-provisional-marker-wrap',
    html: `<span class="baquiano-provisional-marker" aria-label="${esc(ariaLabel)}">+</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    tooltipAnchor: [0, -18],
  })
}

const EQUIP_ICON_SVG: Record<EquipmentCategory, string> = {
  education:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 10-10-5-10 5 10 5 10-5Z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
  health:
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  bridge:
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M3 10h18"/><path d="M5 10v7"/><path d="M19 10v7"/><path d="M5 17a7 7 0 0 1 14 0"/></svg>',
  ford:
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>',
}

const EDU_ZONE_LABEL_KEYS: Record<EducationZone, TranslationKey> = {
  rural: 'edu.zone.rural',
  urban: 'edu.zone.urban',
  unclassified: 'edu.zone.unclassified',
}

const EDU_REASON_KEYS: Record<string, TranslationKey> = {
  WITHIN_VEREDA: 'edu.reason.WITHIN_VEREDA',
  VEREDA_SHARED_BOUNDARY: 'edu.reason.VEREDA_SHARED_BOUNDARY',
  WITHIN_BARRIO: 'edu.reason.WITHIN_BARRIO',
  BARRIO_SHARED_BOUNDARY: 'edu.reason.BARRIO_SHARED_BOUNDARY',
  OUTSIDE_MEDELLIN: 'edu.reason.OUTSIDE_MEDELLIN',
  IN_MEDELLIN_NO_UNIT: 'edu.reason.IN_MEDELLIN_NO_UNIT',
  IN_CORREGIMIENTO_URBAN_HEADER: 'edu.reason.IN_CORREGIMIENTO_URBAN_HEADER',
  IN_EXPANSION_AREA: 'edu.reason.IN_EXPANSION_AREA',
  IN_INSTITUTIONAL_AREA: 'edu.reason.IN_INSTITUTIONAL_AREA',
  IN_UNNAMED_UNIT: 'edu.reason.IN_UNNAMED_UNIT',
  BOUNDARY_CONFLICT_VEREDA_BARRIO: 'edu.reason.BOUNDARY_CONFLICT_VEREDA_BARRIO',
  BOUNDARY_CONFLICT_VEREDA_SPECIAL: 'edu.reason.BOUNDARY_CONFLICT_VEREDA_SPECIAL',
  BOUNDARY_CONFLICT_BARRIO_SPECIAL: 'edu.reason.BOUNDARY_CONFLICT_BARRIO_SPECIAL',
  INVALID_GEOMETRY: 'edu.reason.INVALID_GEOMETRY',
}

function createClusterDivIcon(
  count: number,
  dominantBucket: SemanticEquipmentBucket,
  isMixed: boolean,
  ariaLabel: string,
): L.DivIcon {
  const size = count >= 100 ? 40 : count >= 10 ? 34 : 30
  const modeClass = isMixed ? 'is-mixed' : `is-${dominantBucket}`
  return L.divIcon({
    className: 'baquiano-cluster-marker-wrap',
    html: `<span class="baquiano-cluster-marker ${modeClass}" aria-label="${esc(ariaLabel)}">${count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
  })
}

function clusterTooltipHtml(
  count: number,
  composition: Record<SemanticEquipmentBucket, number>,
  t: TranslateFn,
): string {
  const parts: string[] = []
  if (composition.education_rural > 0) {
    parts.push(`${t('edu.rural.label')}: ${composition.education_rural}`)
  }
  if (composition.education_urban > 0) {
    parts.push(`${t('edu.urban.label')}: ${composition.education_urban}`)
  }
  if (composition.education_unclassified > 0) {
    parts.push(`${t('edu.unclassified.label')}: ${composition.education_unclassified}`)
  }
  if (composition.health > 0) {
    parts.push(`${t('equip.health.label')}: ${composition.health}`)
  }
  if (composition.bridge > 0) {
    parts.push(`${t('equip.bridge.label')}: ${composition.bridge}`)
  }
  if (composition.ford > 0) {
    parts.push(`${t('equip.ford.label')}: ${composition.ford}`)
  }
  return `<strong>${esc(t('map.cluster.tooltip', { count }))}</strong><br /><span>${esc(parts.join(' · '))}</span><br /><em>${esc(t('map.cluster.note'))}</em>`
}

const STEPPING_STONES_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="6" cy="12" rx="3" ry="2.2"/><ellipse cx="13.5" cy="9.5" rx="3" ry="2.2"/><ellipse cx="18.5" cy="14" rx="2.8" ry="2.2"/><path d="M3 18c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 3-1 4 0"/></svg>'

function createEquipmentDivIcon(
  category: EquipmentCategory,
  label: string,
  educationZone?: EducationZone,
  subtype?: string,
  isNeighbor?: boolean,
): L.DivIcon {
  const zoneClass =
    category === 'education'
      ? isNeighbor
        ? ' is-edu-neighbor'
        : educationZone
          ? ` is-edu-${educationZone}`
          : ''
      : ''
  const isSteppingStones = category === 'ford' && subtype === 'ford=stepping_stones'
  const subtypeClass = isSteppingStones ? ' is-ford-stepping' : ''
  const svg = isSteppingStones ? STEPPING_STONES_SVG : EQUIP_ICON_SVG[category]
  return L.divIcon({
    className: 'baquiano-equip-marker-wrap',
    html: `<span class="baquiano-equip-marker is-${category}${zoneClass}${subtypeClass}" aria-label="${esc(label)}">${svg}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
  })
}

function equipmentSubtypeLabel(item: EquipmentFeature, t: TranslateFn): string {
  switch (item.subtype) {
    case 'school':
      return t('popup.equip.subtype.school')
    case 'college':
      return t('popup.equip.subtype.college')
    case 'university':
      return t('popup.equip.subtype.university')
    case 'kindergarten':
      return t('popup.equip.subtype.kindergarten')
    case 'hospital':
      return t('popup.equip.subtype.hospital')
    case 'clinic':
      return t('popup.equip.subtype.clinic')
    case 'man_made=bridge':
      return t('popup.equip.subtype.bridge')
    default:
      if (item.subtype.startsWith('bridge=')) return t('popup.equip.subtype.bridge')
      if (item.subtype === 'ford=stepping_stones') return t('popup.equip.subtype.steppingStones')
      if (item.subtype.startsWith('ford=')) return t('popup.equip.subtype.ford')
      return item.subtype
  }
}

function equipmentPopupHtml(
  item: EquipmentFeature,
  category: EquipmentCategory,
  t: TranslateFn,
  eduClass?: EducationClassificationRecord,
): string {
  const title = item.tags.name ? esc(item.tags.name) : esc(t('popup.equip.unnamed'))
  const subtypeLabel = equipmentSubtypeLabel(item, t)
  const geomLabel = item.geometry
    ? t('popup.equip.geomLine')
    : t('popup.equip.geomPoint')

  const extraKeys = [
    'operator',
    'highway',
    'surface',
    'access',
    'layer',
    'addr:street',
    'addr:full',
    'opening_hours',
  ] as const

  const extraRows = extraKeys
    .filter((k) => Boolean(item.tags[k]))
    .map((k) => `<tr><th>${k}</th><td>${esc(item.tags[k])}</td></tr>`)
    .join('')

  let classRows = ''
  if (category === 'education' && eduClass) {
    const isNeighbor =
      eduClass.withinMedellin === false || eduClass.reason === 'OUTSIDE_MEDELLIN'
    const zoneLabel = isNeighbor
      ? t('edu.neighbor.popupBadge')
      : t(EDU_ZONE_LABEL_KEYS[eduClass.zone])
    const reasonKey = EDU_REASON_KEYS[eduClass.reason]
    const reasonLabel = reasonKey ? t(reasonKey) : eduClass.reason
    const unitLabel = eduClass.unitName
      ? `${eduClass.unitName}${eduClass.comunaName ? ` (${eduClass.comunaName})` : ''}`
      : '—'
    classRows = `
      <tr><th>${esc(t('popup.equip.classLabel'))}</th><td><strong>${esc(zoneLabel)}</strong></td></tr>
      <tr><th>${esc(t('popup.equip.unitLabel'))}</th><td>${esc(unitLabel)}</td></tr>
      <tr><th>${esc(t('popup.equip.reasonLabel'))}</th><td>${esc(reasonLabel)}</td></tr>
    `
  }

  const titleClass =
    category === 'education' && eduClass
      ? `popup-equip-education-${eduClass.zone}`
      : `popup-equip-${category}`

  const fordNoteHtml =
    category === 'ford'
      ? `<div class="popup-note">${esc(
          item.subtype === 'ford=stepping_stones'
            ? t('popup.equip.steppingStonesNote')
            : t('popup.equip.fordNote'),
        )}</div>`
      : ''

  return `
    <div class="popup">
      <div class="popup-title ${titleClass}">${title}</div>
      <div class="popup-id">${esc(t('popup.equip.osmId', { type: item.osmType, id: item.id }))}</div>
      <table class="popup-table">
        <tr><th>${esc(t('popup.equip.typeLabel'))}</th><td>${esc(subtypeLabel)}</td></tr>
        <tr><th>${esc(t('popup.equip.geometryLabel'))}</th><td>${esc(geomLabel)}</td></tr>
        ${classRows}
        ${extraRows}
      </table>
      ${fordNoteHtml}
      <div class="popup-warn">
        <strong>${esc(t('popup.equip.warningTitle'))}</strong>
        ${esc(t('popup.equip.warningBody'))}
      </div>
    </div>`
}

interface InteractiveLayer extends L.Layer {
  options: L.LayerOptions & { interactive?: boolean }
  getElement?: () => Element | undefined
}

function setLayerInteractivity(
  layer: L.Layer,
  interactive: boolean,
  savedMap?: Map<L.Layer, boolean>,
): void {
  const target = layer as InteractiveLayer
  if (typeof target.options?.interactive === 'boolean') {
    if (savedMap && !savedMap.has(layer)) {
      savedMap.set(layer, target.options.interactive)
    }
    target.options.interactive = interactive
  }
  const el = target.getElement?.()
  if (el instanceof HTMLElement || el instanceof SVGElement) {
    el.style.pointerEvents = interactive ? '' : 'none'
  }
}

export default function MapView({
  osm,
  equipments,
  territorial,
  demo,
  reports,
  visible,
  equipmentVisible,
  educationZoneVisible,
  showNeighborEducation = false,
  territorialVisible,
  showDemo,
  showPilotAoi,
  showExploratoryAoi = false,
  showReports,
  reportMediaUrls = {},
  selectingLocation,
  provisionalLocation,
  focusRequest,
  isOnline,
  syncAvailable = false,
  baseLayer,
  onSelectLocation,
  onToggleBaseLayer,
  onTileLoad,
  onTileError,
}: Props) {
  const { t, formatDate, formatNumber } = useI18n()
  const [mapZoom, setMapZoom] = useState<number>(13)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const exploratoryAoiRef = useRef<L.Rectangle | null>(null)
  const baseLayerBtnRef = useRef<HTMLButtonElement | null>(null)
  const northElRef = useRef<HTMLDivElement | null>(null)
  const adminLayersRef = useRef<Record<TerritorialLayerId, L.LayerGroup | null>>({
    municipalities: null,
    comunas: null,
    corregimientos: null,
    barrios: null,
    veredas: null,
    hydrography: null,
    localRoads: null,
  })
  const pilotLayerRef = useRef<L.LayerGroup | null>(null)
  const osmLayerRef = useRef<L.LayerGroup | null>(null)
  const equipmentLayersRef = useRef<Record<EquipmentCategory, L.LayerGroup | null>>({
    education: null,
    health: null,
    bridge: null,
    ford: null,
  })
  const demoLayerRef = useRef<L.LayerGroup | null>(null)
  const reportsLayerRef = useRef<L.LayerGroup | null>(null)
  const provisionalLayerRef = useRef<L.LayerGroup | null>(null)
  const reportMarkersRef = useRef<Map<string, L.Marker>>(new Map())
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const toggleBaseLayerRef = useRef(onToggleBaseLayer)
  const tileLoadRef = useRef(onTileLoad)
  const tileErrorRef = useRef(onTileError)
  const selectLocationRef = useRef(onSelectLocation)
  const selectingRef = useRef(selectingLocation)
  const reportsRef = useRef(reports)
  const savedInteractivityRef = useRef<Map<L.Layer, boolean>>(new Map())

  // Los callbacks se guardan en refs para que el efecto de la capa de teselas
  // dependa solo de `isOnline` y `baseLayer`, y no se remonte en cada render.
  useEffect(() => {
    toggleBaseLayerRef.current = onToggleBaseLayer
    tileLoadRef.current = onTileLoad
    tileErrorRef.current = onTileError
    selectLocationRef.current = onSelectLocation
    selectingRef.current = selectingLocation
    reportsRef.current = reports
  }, [onToggleBaseLayer, onTileLoad, onTileError, onSelectLocation, selectingLocation, reports])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      preferCanvas: true,
      zoomControl: true,
      minZoom: 9,
      maxZoom: 18,
    }).setView([6.22, -75.66], 13)

    map.attributionControl.setPrefix('')

    // Escala gráfica métrica dinámica (se actualiza automáticamente al cambiar zoom).
    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map)

    // Indicador discreto de norte geográfico (el mapa no permite rotación).
    const northControl = new L.Control({ position: 'topleft' })
    northControl.onAdd = () => {
      const box = L.DomUtil.create('div', 'baquiano-north-control')
      box.setAttribute('role', 'img')
      box.setAttribute('aria-label', t('map.northAria'))
      box.title = t('map.northTitle')
      box.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg><span>N</span>'
      northElRef.current = box
      return box
    }
    northControl.addTo(map)

    map.on('zoomend', () => {
      setMapZoom(map.getZoom())
    })

    adminLayersRef.current = {
      municipalities: L.layerGroup().addTo(map),
      comunas: L.layerGroup().addTo(map),
      corregimientos: L.layerGroup().addTo(map),
      barrios: L.layerGroup().addTo(map),
      veredas: L.layerGroup().addTo(map),
      hydrography: L.layerGroup().addTo(map),
      localRoads: L.layerGroup().addTo(map),
    }
    pilotLayerRef.current = L.layerGroup().addTo(map)
    osmLayerRef.current = L.layerGroup().addTo(map)
    demoLayerRef.current = L.layerGroup().addTo(map)
    equipmentLayersRef.current = {
      bridge: L.layerGroup().addTo(map),
      ford: L.layerGroup().addTo(map),
      health: L.layerGroup().addTo(map),
      education: L.layerGroup().addTo(map),
    }
    reportsLayerRef.current = L.layerGroup().addTo(map)
    provisionalLayerRef.current = L.layerGroup().addTo(map)

    // Conmutador de fondo: botón con icono de capas en los controles de Leaflet.
    const baseControl = new L.Control({ position: 'topright' })
    baseControl.onAdd = () => {
      const wrap = L.DomUtil.create('div', 'leaflet-bar baquiano-baselayer')
      const btn = L.DomUtil.create('button', 'baquiano-baselayer-btn', wrap)
      btn.type = 'button'
      btn.title = t('map.baseLayerToggle')
      btn.setAttribute('aria-label', t('map.baseLayerToggle'))
      btn.innerHTML = LAYERS_ICON
      baseLayerBtnRef.current = btn
      L.DomEvent.disableClickPropagation(wrap)
      L.DomEvent.on(btn, 'click', (ev) => {
        L.DomEvent.stop(ev)
        toggleBaseLayerRef.current()
      })
      return wrap
    }
    baseControl.addTo(map)

    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      exploratoryAoiRef.current = null
      baseLayerBtnRef.current = null
      northElRef.current = null
      adminLayersRef.current = {
        municipalities: null,
        comunas: null,
        corregimientos: null,
        barrios: null,
        veredas: null,
        hydrography: null,
        localRoads: null,
      }
      pilotLayerRef.current = null
      osmLayerRef.current = null
      equipmentLayersRef.current = {
        education: null,
        health: null,
        bridge: null,
        ford: null,
      }
      demoLayerRef.current = null
      reportsLayerRef.current = null
      provisionalLayerRef.current = null
      reportMarkersRef.current.clear()
      savedInteractivityRef.current.clear()
      tileLayerRef.current = null
    }
  }, [])

  // Actualiza tooltip del AOI exploratorio y etiquetas de controles al cambiar idioma.
  useEffect(() => {
    exploratoryAoiRef.current?.setTooltipContent(t('map.exploratoryAoiTooltip'))
    if (baseLayerBtnRef.current) {
      const label = t('map.baseLayerToggle')
      baseLayerBtnRef.current.title = label
      baseLayerBtnRef.current.setAttribute('aria-label', label)
    }
    if (northElRef.current) {
      northElRef.current.setAttribute('aria-label', t('map.northAria'))
      northElRef.current.title = t('map.northTitle')
    }
  }, [t])

  // AOI exploratorio: oculto por defecto en el mapa comunitario; activable bajo demanda.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (showExploratoryAoi && !exploratoryAoiRef.current) {
      const rect = L.rectangle(EXPLORATORY_AOI_BOUNDS, {
        ...TECHNICAL_AREA_STYLES.exploratoryAoi,
        interactive: !selectingRef.current,
      })
        .bindTooltip(t('map.exploratoryAoiTooltip'), { sticky: true })
        .addTo(map)
      rect.bringToBack()
      exploratoryAoiRef.current = rect
    } else if (!showExploratoryAoi && exploratoryAoiRef.current) {
      map.removeLayer(exploratoryAoiRef.current)
      exploratoryAoiRef.current = null
    }
  }, [showExploratoryAoi, t])

  // Montaje y desmontaje del fondo OSM. Solo se dibuja si hay red y el usuario
  // no ha elegido el fondo oscuro. Al perder la conexion se retira de inmediato.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const shouldShow = isOnline && baseLayer === 'osm'

    if (shouldShow && !tileLayerRef.current) {
      const layer = L.tileLayer(OSM_TILE_URL, {
        subdomains: ['a', 'b', 'c'],
        attribution: OSM_ATTRIBUTION,
        maxZoom: 19,
        tileSize: 256,
        // Menos peticiones mientras se arrastra el mapa: uso respetuoso
        // del servidor publico de teselas de OSM.
        updateWhenIdle: true,
      })
      // Un fallo de teselas nunca debe interrumpir la aplicacion.
      layer.on('tileload', () => tileLoadRef.current())
      layer.on('tileerror', () => tileErrorRef.current())
      layer.addTo(map)
      tileLayerRef.current = layer
    } else if (!shouldShow && tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
      tileLayerRef.current = null
    }
  }, [isOnline, baseLayer])

  useEffect(() => {
    const group = osmLayerRef.current
    if (!group || !osm) return

    group.clearLayers()

    for (const way of osm.ways) {
      if (!visible[way.cls]) continue
      const style = CLASS_STYLES[way.cls]
      const line = L.polyline(way.latlngs, {
        color: style.color,
        weight: style.weight,
        dashArray: style.dashArray,
        opacity: 0.9,
        interactive: !selectingRef.current,
      }).bindPopup(popupHtml(way, t), { maxWidth: 320 })

      if (selectingRef.current) {
        savedInteractivityRef.current.set(line, true)
      }
      line.addTo(group)
    }
  }, [osm, visible, t])

  useEffect(() => {
    const group = demoLayerRef.current
    if (!group) return

    group.clearLayers()
    if (!showDemo) return

    for (const f of demo) {
      const line = L.polyline(f.latlngs, {
        color: '#e879f9',
        weight: 5,
        dashArray: '10 6',
        opacity: 1,
        interactive: !selectingRef.current,
      }).bindPopup(demoPopupHtml(f, t), { maxWidth: 320 })

      if (selectingRef.current) {
        savedInteractivityRef.current.set(line, true)
      }
      line.addTo(group)
    }
  }, [demo, showDemo, t])

  // Capa independiente para el área piloto provisional El Salado.
  useEffect(() => {
    const group = pilotLayerRef.current
    if (!group) return

    group.clearLayers()
    if (!showPilotAoi) return

    const rect = L.rectangle(PROVISIONAL_PILOT_BOUNDS, {
      ...TECHNICAL_AREA_STYLES.elSaladoPilot,
      interactive: !selectingRef.current,
    })
      .bindTooltip(t('map.pilotTooltip', { name: t('panel.layerPilotName') }), {
        sticky: true,
      })
      .bindPopup(pilotPopupHtml(t), { maxWidth: 320 })

    if (selectingRef.current) {
      savedInteractivityRef.current.set(rect, true)
    }
    rect.addTo(group)
    // En Canvas compartido, mantener el piloto y el AOI exploratorio al fondo
    // para que las vías OSM siempre tengan prioridad de dibujo y clic.
    rect.bringToBack()
    exploratoryAoiRef.current?.bringToBack()
  }, [showPilotAoi, t])

  // Capas territoriales locales (Grupos 1 y 2) en Canvas compartido.
  useEffect(() => {
    const groups = adminLayersRef.current
    const ids: TerritorialLayerId[] = [
      'municipalities',
      'comunas',
      'corregimientos',
      'barrios',
      'veredas',
      'hydrography',
      'localRoads',
    ]
    for (const id of ids) {
      groups[id]?.clearLayers()
    }

    const pushToBack = (layer: L.GeoJSON) => {
      layer.eachLayer((child) => {
        if ('bringToBack' in child && typeof child.bringToBack === 'function') {
          ;(child as L.Path).bringToBack()
        }
        if (selectingRef.current) {
          savedInteractivityRef.current.set(child, true)
        }
      })
    }

    // 1. Municipios de Antioquia (MGN 2024) — contexto administrativo (interactive: false)
    if (territorialVisible.municipalities && territorial.municipalities && groups.municipalities) {
      const lyr = L.geoJSON(territorial.municipalities as unknown as GeoJSON.GeoJsonObject, {
        interactive: false,
        filter: (feat) =>
          getTerritorialStyle('municipalities', feat?.geometry?.type, feat?.properties)
            .renderMode !== 'omit',
        style: (feat) => {
          const decision = getTerritorialStyle(
            'municipalities',
            feat?.geometry?.type,
            feat?.properties,
          )
          return decision.renderMode === 'path' ? decision.style : { opacity: 0, fillOpacity: 0 }
        },
        pointToLayer: (feat, latlng) => {
          const decision = getTerritorialStyle(
            'municipalities',
            feat?.geometry?.type,
            feat?.properties,
          )
          return L.circleMarker(
            latlng,
            decision.renderMode === 'point'
              ? { ...decision.pointStyle, interactive: false }
              : { radius: 0, opacity: 0, interactive: false },
          )
        },
      }).addTo(groups.municipalities)
      pushToBack(lyr)
    }

    // 2. Comunas y Corregimientos — contexto administrativo (interactive: false)
    if (
      territorial.comunasCorregimientos &&
      (territorialVisible.comunas || territorialVisible.corregimientos)
    ) {
      const renderCC = (kind: 'comuna' | 'corregimiento', group: L.LayerGroup | null) => {
        if (!group) return
        const layerType = kind === 'corregimiento' ? 'corregimientos' : 'comunas'
        const lyr = L.geoJSON(territorial.comunasCorregimientos as unknown as GeoJSON.GeoJsonObject, {
          interactive: false,
          filter: (feat) =>
            feat?.properties?.kind === kind &&
            getTerritorialStyle(layerType, feat?.geometry?.type, feat?.properties).renderMode !==
              'omit',
          style: (feat) => {
            const decision = getTerritorialStyle(
              layerType,
              feat?.geometry?.type,
              feat?.properties,
            )
            return decision.renderMode === 'path' ? decision.style : { opacity: 0, fillOpacity: 0 }
          },
          pointToLayer: (feat, latlng) => {
            const decision = getTerritorialStyle(
              layerType,
              feat?.geometry?.type,
              feat?.properties,
            )
            return L.circleMarker(
              latlng,
              decision.renderMode === 'point'
                ? { ...decision.pointStyle, interactive: false }
                : { radius: 0, opacity: 0, interactive: false },
            )
          },
        }).addTo(group)
        pushToBack(lyr)
      }
      if (territorialVisible.comunas) renderCC('comuna', groups.comunas)
      if (territorialVisible.corregimientos) renderCC('corregimiento', groups.corregimientos)
    }

    // 3. Barrios y Veredas — contexto administrativo (interactive: false)
    if (
      territorial.barriosVeredas &&
      (territorialVisible.barrios || territorialVisible.veredas)
    ) {
      const renderBV = (targetSubtipo: 1 | 2, group: L.LayerGroup | null) => {
        if (!group) return
        const layerType = targetSubtipo === 2 ? 'veredas' : 'barrios'
        const lyr = L.geoJSON(territorial.barriosVeredas as unknown as GeoJSON.GeoJsonObject, {
          interactive: false,
          filter: (feat) =>
            Number(feat?.properties?.subtipo) === targetSubtipo &&
            getTerritorialStyle(layerType, feat?.geometry?.type, feat?.properties).renderMode !==
              'omit',
          style: (feat) => {
            const decision = getTerritorialStyle(
              layerType,
              feat?.geometry?.type,
              feat?.properties,
            )
            return decision.renderMode === 'path' ? decision.style : { opacity: 0, fillOpacity: 0 }
          },
          pointToLayer: (feat, latlng) => {
            const decision = getTerritorialStyle(
              layerType,
              feat?.geometry?.type,
              feat?.properties,
            )
            return L.circleMarker(
              latlng,
              decision.renderMode === 'point'
                ? { ...decision.pointStyle, interactive: false }
                : { radius: 0, opacity: 0, interactive: false },
            )
          },
        }).addTo(group)
        pushToBack(lyr)
      }
      if (territorialVisible.barrios) renderBV(1, groups.barrios)
      if (territorialVisible.veredas) renderBV(2, groups.veredas)
    }

    // 4. Red hídrica local — simbología centralizada (líneas sin relleno; polígonos no clasificados omitidos)
    if (territorialVisible.hydrography && territorial.hydrography && groups.hydrography) {
      const lyr = L.geoJSON(territorial.hydrography as unknown as GeoJSON.GeoJsonObject, {
        interactive: !selectingRef.current,
        filter: (feat) =>
          getTerritorialStyle('hydrography', feat?.geometry?.type, feat?.properties)
            .renderMode !== 'omit',
        style: (feat) => {
          const decision = getTerritorialStyle(
            'hydrography',
            feat?.geometry?.type,
            feat?.properties,
          )
          return decision.renderMode === 'path'
            ? decision.style
            : { fill: false, fillOpacity: 0, opacity: 0 }
        },
        pointToLayer: (feat, latlng) => {
          const decision = getTerritorialStyle(
            'hydrography',
            feat?.geometry?.type,
            feat?.properties,
          )
          return L.circleMarker(
            latlng,
            decision.renderMode === 'point'
              ? decision.pointStyle
              : { radius: 0, opacity: 0 },
          )
        },
        onEachFeature: (feat, layer) => {
          const p = feat.properties ?? {}
          layer.bindPopup(
            `<div class="popup">
              <div class="popup-title popup-hydro">${esc(String(p.name || t('popup.terr.hydroTitle')))}</div>
              <div class="popup-id">${esc(t('popup.terr.hydroTitle'))}</div>
              <table class="popup-table">
                <tr><th>${esc(t('popup.terr.hydroHierarchy'))}</th><td>${esc(String(p.hierarchyLabel ?? '—'))}</td></tr>
                <tr><th>${esc(t('popup.terr.length'))}</th><td>${esc(formatNumber(Number(p.lengthM ?? 0)))} m</td></tr>
                <tr><th>${esc(t('popup.terr.updated'))}</th><td>${esc(String(p.updatedAt ?? ''))}</td></tr>
              </table>
              <div class="popup-warn">${esc(t('popup.terr.hydroWarn'))}<br />${esc(t('popup.terr.localLicenseWarn'))}</div>
            </div>`,
            { maxWidth: 290 },
          )
        },
      }).addTo(groups.hydrography)
      lyr.eachLayer((child) => {
        if (selectingRef.current) {
          savedInteractivityRef.current.set(child, true)
        }
      })
    }

    // 5. Malla vial local — simbología centralizada (líneas sin relleno; diferenciada de OSM e hidrografía)
    if (territorialVisible.localRoads && territorial.localRoads && groups.localRoads) {
      const lyr = L.geoJSON(territorial.localRoads as unknown as GeoJSON.GeoJsonObject, {
        interactive: !selectingRef.current,
        filter: (feat) =>
          getTerritorialStyle('localRoads', feat?.geometry?.type, feat?.properties)
            .renderMode !== 'omit',
        style: (feat) => {
          const decision = getTerritorialStyle(
            'localRoads',
            feat?.geometry?.type,
            feat?.properties,
          )
          return decision.renderMode === 'path'
            ? decision.style
            : { fill: false, fillOpacity: 0, opacity: 0 }
        },
        pointToLayer: (feat, latlng) => {
          const decision = getTerritorialStyle(
            'localRoads',
            feat?.geometry?.type,
            feat?.properties,
          )
          return L.circleMarker(
            latlng,
            decision.renderMode === 'point'
              ? decision.pointStyle
              : { radius: 0, opacity: 0 },
          )
        },
        onEachFeature: (feat, layer) => {
          const p = feat.properties ?? {}
          layer.bindPopup(
            `<div class="popup">
              <div class="popup-title popup-localroad">${esc(String(p.name || t('popup.terr.localRoadTitle')))}</div>
              <div class="popup-id">${esc(t('popup.terr.localRoadTitle'))}</div>
              <table class="popup-table">
                <tr><th>${esc(t('popup.terr.localRoadScope'))}</th><td>${esc(String(p.scope ?? '—'))}</td></tr>
                <tr><th>${esc(t('popup.terr.localRoadHierarchy'))}</th><td>${esc(String(p.hierarchy ?? '—'))}</td></tr>
                <tr><th>${esc(t('popup.terr.localRoadStatus'))}</th><td>${esc(String(p.status ?? '—'))}</td></tr>
                <tr><th>${esc(t('popup.terr.length'))}</th><td>${esc(formatNumber(Number(p.lengthM ?? 0)))} m</td></tr>
              </table>
              <div class="popup-warn">${esc(t('popup.terr.localRoadWarn'))}<br />${esc(t('popup.terr.localLicenseWarn'))}</div>
            </div>`,
            { maxWidth: 290 },
          )
        },
      }).addTo(groups.localRoads)
      lyr.eachLayer((child) => {
        if (selectingRef.current) {
          savedInteractivityRef.current.set(child, true)
        }
      })
    }

    // Siempre mantener los rectángulos técnicos al fondo del Canvas compartido
    exploratoryAoiRef.current?.bringToBack()
  }, [territorial, territorialVisible, t, formatNumber])

  // Capas independientes para equipamientos, puentes y vados OSM (con agrupación determinista por zoom).
  useEffect(() => {
    const groups = equipmentLayersRef.current
    for (const cat of EQUIPMENT_CATEGORIES) {
      groups[cat]?.clearLayers()
    }
    if (!equipments) return

    const eduRecords = territorial.educationClassification?.records ?? null
    const clusterable: ClusterablePoint<{
      item: EquipmentFeature
      cat: EquipmentCategory
      eduClass?: EducationClassificationRecord
    }>[] = []

    for (const item of equipments.items) {
      for (const cat of item.categories) {
        const group = groups[cat]
        if (!group) continue

        let eduClass: EducationClassificationRecord | undefined
        if (cat === 'education') {
          eduClass = eduRecords?.[item.key]
          if (eduClass) {
            const withinMedellin =
              eduClass.withinMedellin ?? eduClass.reason !== 'OUTSIDE_MEDELLIN'
            if (!withinMedellin) {
              if (!showNeighborEducation) continue
            } else if (!educationZoneVisible[eduClass.zone]) {
              continue
            }
          } else if (!equipmentVisible.education) {
            continue
          }
        } else if (!equipmentVisible[cat]) {
          continue
        }

        if (cat === 'bridge' && item.geometry && item.geometry.length >= 2) {
          const popup = equipmentPopupHtml(item, cat, t, eduClass)
          const line = L.polyline(item.geometry, {
            color: '#7c3aed',
            weight: 4,
            opacity: 0.9,
            fill: false,
            fillOpacity: 0,
            interactive: !selectingRef.current,
          }).bindPopup(popup, { maxWidth: 320 })

          if (selectingRef.current) {
            savedInteractivityRef.current.set(line, true)
          }
          line.addTo(group)
          continue
        }

        const bucket: SemanticEquipmentBucket =
          cat === 'education'
            ? eduClass?.zone === 'rural'
              ? 'education_rural'
              : eduClass?.zone === 'urban'
                ? 'education_urban'
                : 'education_unclassified'
            : cat

        clusterable.push({
          id: `${item.key}:${cat}`,
          lat: item.lat,
          lon: item.lon,
          bucket,
          payload: { item, cat, eduClass },
        })
      }
    }

    const nodes = clusterPointsByZoom(clusterable, mapZoom)
    const map = mapRef.current

    for (const node of nodes) {
      if (node.kind === 'single') {
        const { item, cat, eduClass } = node.item.payload
        const group = groups[cat]
        if (!group) continue
        const label = item.tags.name ?? equipmentSubtypeLabel(item, t)
        const popup = equipmentPopupHtml(item, cat, t, eduClass)
        const isNeighbor = Boolean(
          cat === 'education' &&
            eduClass &&
            (eduClass.withinMedellin === false || eduClass.reason === 'OUTSIDE_MEDELLIN'),
        )
        const marker = L.marker([item.lat, item.lon], {
          icon: createEquipmentDivIcon(
            cat,
            label,
            eduClass?.zone,
            item.subtype,
            isNeighbor,
          ),
          interactive: !selectingRef.current,
          title: label,
          alt: label,
        }).bindPopup(popup, { maxWidth: 320 })

        if (selectingRef.current) {
          savedInteractivityRef.current.set(marker, true)
        }
        marker.addTo(group)
      } else {
        const targetGroup = groups.education ?? groups.health ?? groups.ford ?? groups.bridge
        if (!targetGroup) continue
        const marker = L.marker([node.lat, node.lon], {
          icon: createClusterDivIcon(
            node.count,
            node.dominantBucket,
            node.isMixed,
            t('map.cluster.aria', { count: node.count }),
          ),
          interactive: !selectingRef.current,
          zIndexOffset: 200,
        }).bindTooltip(clusterTooltipHtml(node.count, node.composition, t), {
          direction: 'top',
        })

        marker.on('click', () => {
          if (selectingRef.current || !map) return
          const nextZoom = Math.min(18, Math.max(map.getZoom() + 2, 15))
          map.setView([node.lat, node.lon], nextZoom, { animate: true })
        })

        if (selectingRef.current) {
          savedInteractivityRef.current.set(marker, true)
        }
        marker.addTo(targetGroup)
      }
    }
  }, [
    equipments,
    equipmentVisible,
    educationZoneVisible,
    showNeighborEducation,
    territorial.educationClassification,
    mapZoom,
    t,
  ])

  // Capa independiente para reportes comunitarios definitivos.
  useEffect(() => {
    const group = reportsLayerRef.current
    if (!group) return

    group.clearLayers()
    reportMarkersRef.current.clear()
    if (!showReports) return

    for (const report of reports) {
      const label = t(REPORT_TYPE_KEYS[report.type])
      const marker = L.marker([report.latitude, report.longitude], {
        icon: createReportDivIcon(report.type, label),
        interactive: !selectingRef.current,
        title: t('map.reportMarkerTitle', { label }),
        alt: label,
      }).bindPopup(reportPopupHtml(report, t, formatDate, syncAvailable, reportMediaUrls[report.id]), { maxWidth: 300 })

      if (selectingRef.current) {
        savedInteractivityRef.current.set(marker, true)
      }
      marker.addTo(group)
      reportMarkersRef.current.set(report.id, marker)
    }
  }, [reports, showReports, t, formatDate, syncAvailable, reportMediaUrls])

  // Marcador provisional independiente (nunca persiste ni se mezcla con definitivos).
  useEffect(() => {
    const group = provisionalLayerRef.current
    if (!group) return

    group.clearLayers()
    if (!provisionalLocation) return

    L.marker([provisionalLocation.latitude, provisionalLocation.longitude], {
      icon: createProvisionalDivIcon(t('map.provisionalMarkerAria')),
      interactive: false,
      zIndexOffset: 1000,
    })
      .bindTooltip(t('map.provisionalTooltip'), {
        permanent: true,
        direction: 'top',
        offset: [0, -18],
        className: 'baquiano-provisional-tooltip',
      })
      .addTo(group)
  }, [provisionalLocation, t])

  // Gestión temporal de eventos e interactividad durante la selección manual.
  // Restaura siempre el estado previo al cancelar, guardar o salir del modo.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!selectingLocation) return

    const saved = new Map<L.Layer, boolean>()
    savedInteractivityRef.current = saved

    map.closePopup()

    const suspendGroup = (group: L.LayerGroup | null) => {
      if (!group) return
      group.eachLayer((layer) => setLayerInteractivity(layer, false, saved))
    }

    if (exploratoryAoiRef.current) {
      setLayerInteractivity(exploratoryAoiRef.current, false, saved)
    }
    // Las capas administrativas tienen interactive: false de forma permanente;
    // solo se suspenden las capas interactivas durante la selección de ubicación.
    for (const id of ['hydrography', 'localRoads'] as const) {
      suspendGroup(adminLayersRef.current[id])
    }
    suspendGroup(pilotLayerRef.current)
    suspendGroup(osmLayerRef.current)
    for (const cat of EQUIPMENT_CATEGORIES) {
      suspendGroup(equipmentLayersRef.current[cat])
    }
    suspendGroup(demoLayerRef.current)
    suspendGroup(reportsLayerRef.current)

    const handleMapClick = (ev: L.LeafletMouseEvent) => {
      selectLocationRef.current({
        latitude: ev.latlng.lat,
        longitude: ev.latlng.lng,
      })
    }

    map.on('click', handleMapClick)

    return () => {
      map.off('click', handleMapClick)
      saved.forEach((wasInteractive, layer) => {
        setLayerInteractivity(layer, wasInteractive)
      })
      saved.clear()
      savedInteractivityRef.current = new Map()
    }
  }, [selectingLocation])

  // Centrar mapa y abrir popup al seleccionar un reporte desde la lista.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusRequest) return

    const target = reportsRef.current.find((r) => r.id === focusRequest.id)
    if (!target) return

    const nextZoom = Math.max(map.getZoom(), 16)
    map.setView([target.latitude, target.longitude], nextZoom, { animate: true })

    const marker = reportMarkersRef.current.get(target.id)
    if (marker) {
      marker.openPopup()
    }
  }, [focusRequest])

  return (
    <div
      ref={containerRef}
      className={selectingLocation ? 'map is-selecting-location' : 'map'}
      data-base-layer={baseLayer}
      data-selecting-location={selectingLocation ? 'true' : 'false'}
      aria-label={t('map.ariaLabel')}
    />
  )
}
