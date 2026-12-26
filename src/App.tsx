import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapView, {
  type BaseLayer,
  type ReportFocusRequest,
} from './components/MapView'
import Legend from './components/Legend'
import ProvenanceBanner from './components/ProvenanceBanner'
import ConnectionStatus from './components/ConnectionStatus'
import ReportForm, { type SelectedLocation } from './components/ReportForm'
import ReportList from './components/ReportList'
import StatsPanel from './components/StatsPanel'
import AiAssistantPanel from './components/AiAssistantPanel'
import { HelpModal, type HelpTab } from './components/HelpModal'
import { InfoHint } from './components/InfoHint'
import LanguageSelector from './i18n/LanguageSelector'
import { useI18n, type TranslationParams } from './i18n/I18nContext'
import type { TranslationKey } from './i18n/es'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import {
  createCommunityReport,
  generateReportId,
  type CommunityReport,
  type ReportType,
} from './domain/communityReport'
import {
  ReportStoreError,
  createReportWithMedia,
  deleteReport,
  getAllReports,
  getReportMedia,
  saveLocalTombstone,
  type ReportStoreErrorCode,
} from './lib/reportStore'
import type { ReportMediaDraft } from './lib/reportMedia'
import { isSyncConfigured, syncCommunityReports } from './lib/communitySync'
import { clearToken, readToken } from './lib/auth'
import LoginForm from './components/LoginForm'
import {
  CARTOGRAPHY_STYLES,
  EQUIPMENT_PALETTE,
  summarizeExcludedHydrography,
  type VectorPathStyle,
} from './lib/cartography'
import { computeTerritorialStats } from './lib/networkStats'
import { DEFAULT_VISIBILITY, HIGHWAY_ORDER, type HighwayClass } from './lib/classify'
import {
  DEFAULT_EDUCATION_ZONE_VISIBILITY,
  DEFAULT_EQUIPMENT_VISIBILITY,
  DEFAULT_TERRITORIAL_VISIBILITY,
  EDUCATION_ZONES,
  loadDemoDataset,
  loadEquipmentDataset,
  loadOsmDataset,
  loadTerritorialBundle,
  type DemoFeature,
  type EducationZone,
  type EquipmentCategory,
  type EquipmentDataset,
  type OsmDataset,
  type TerritorialBundle,
  type TerritorialLayerId,
} from './lib/loadData'

const EQUIP_LABEL_KEYS: Record<EquipmentCategory, TranslationKey> = {
  education: 'equip.education.label',
  health: 'equip.health.label',
  bridge: 'equip.bridge.label',
  ford: 'equip.ford.label',
}

const EQUIP_HINT_KEYS: Record<EquipmentCategory, TranslationKey> = {
  education: 'equip.education.hint',
  health: 'equip.health.hint',
  bridge: 'equip.bridge.hint',
  ford: 'equip.ford.hint',
}

const EDU_ZONE_LABEL_KEYS: Record<EducationZone, TranslationKey> = {
  rural: 'edu.rural.label',
  urban: 'edu.urban.label',
  unclassified: 'edu.unclassified.label',
}

const EDU_ZONE_HINT_KEYS: Record<EducationZone, TranslationKey> = {
  rural: 'edu.rural.hint',
  urban: 'edu.urban.hint',
  unclassified: 'edu.unclassified.hint',
}

const EMPTY_TERRITORIAL: TerritorialBundle = {
  municipalities: null,
  comunasCorregimientos: null,
  barriosVeredas: null,
  hydrography: null,
  localRoads: null,
  educationClassification: null,
}

function territorialSwatchStyle(id: TerritorialLayerId): React.CSSProperties {
  const map: Record<TerritorialLayerId, VectorPathStyle> = {
    municipalities: CARTOGRAPHY_STYLES.municipality,
    comunas: CARTOGRAPHY_STYLES.comuna,
    corregimientos: CARTOGRAPHY_STYLES.corregimiento,
    barrios: CARTOGRAPHY_STYLES.barrio,
    veredas: CARTOGRAPHY_STYLES.vereda,
    hydrography: CARTOGRAPHY_STYLES.hydrographyPrimary,
    localRoads: CARTOGRAPHY_STYLES.localRoadExisting,
  }
  const s = map[id]
  if (s.fill && s.fillOpacity > 0) {
    return {
      height: '12px',
      border: `1.5px solid ${s.color}`,
      backgroundColor: `rgba(100, 116, 139, ${s.fillOpacity})`,
      borderRadius: '3px',
    }
  }
  return {
    borderColor: s.color,
    borderTopWidth: `${Math.max(2, s.weight)}px`,
    borderStyle: s.dashArray ? 'dashed' : 'solid',
  }
}

const STORE_ERROR_KEYS: Record<ReportStoreErrorCode, TranslationKey> = {
  UNAVAILABLE: 'store.error.UNAVAILABLE',
  OPEN_ERROR: 'store.error.OPEN_ERROR',
  BLOCKED: 'store.error.BLOCKED',
  VALIDATION_ERROR: 'store.error.VALIDATION_ERROR',
  DUPLICATE_ID: 'store.error.DUPLICATE_ID',
  WRITE_ERROR: 'store.error.WRITE_ERROR',
  READ_ERROR: 'store.error.READ_ERROR',
  DELETE_ERROR: 'store.error.DELETE_ERROR',
  SYNC_ERROR: 'store.error.SYNC_ERROR',
}

type LoadStatus = 'loading' | 'ready' | 'no-data'
type PanelTab = 'layers' | 'reports' | 'stats'
type FeedbackKind = 'success' | 'error'

interface FeedbackMessage {
  kind: FeedbackKind
  key: TranslationKey
}

const BASE_LAYER_STORAGE_KEY = 'baquiano:baseLayerPreference'

/** Preferencia guardada. Por defecto OSM; solo 'dark' desactiva el fondo. */
function readBaseLayerPreference(): BaseLayer {
  if (typeof localStorage === 'undefined') return 'osm'
  try {
    return localStorage.getItem(BASE_LAYER_STORAGE_KEY) === 'dark' ? 'dark' : 'osm'
  } catch {
    // localStorage puede estar bloqueado: la app sigue funcionando sin recordar.
    return 'osm'
  }
}

function writeBaseLayerPreference(value: BaseLayer): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(BASE_LAYER_STORAGE_KEY, value)
  } catch {
    // No se persiste la preferencia. No es un fallo bloqueante.
  }
}

const DEVICE_ID_STORAGE_KEY = 'baquiano:deviceId'

function readOrCreateDeviceId(): string {
  if (typeof localStorage === 'undefined') return 'unknown'
  try {
    let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, id)
    }
    return id
  } catch {
    return 'unknown'
  }
}

export default function App() {
  const { t, formatNumber } = useI18n()
  const [osm, setOsm] = useState<OsmDataset | null>(null)
  const [equipments, setEquipments] = useState<EquipmentDataset | null>(null)
  const [territorial, setTerritorial] = useState<TerritorialBundle>(EMPTY_TERRITORIAL)
  const [equipmentsStatus, setEquipmentsStatus] = useState<'loading' | 'ready' | 'missing'>(
    'loading',
  )
  const [demo, setDemo] = useState<DemoFeature[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [visible, setVisible] = useState<Record<HighwayClass, boolean>>(DEFAULT_VISIBILITY)
  const [equipmentVisible, setEquipmentVisible] = useState<
    Record<EquipmentCategory, boolean>
  >(DEFAULT_EQUIPMENT_VISIBILITY)
  const [educationZoneVisible, setEducationZoneVisible] = useState<
    Record<EducationZone, boolean>
  >(DEFAULT_EDUCATION_ZONE_VISIBILITY)
  const [showNeighborEducation, setShowNeighborEducation] = useState(false)
  const [territorialVisible, setTerritorialVisible] = useState<
    Record<TerritorialLayerId, boolean>
  >(DEFAULT_TERRITORIAL_VISIBILITY)
  const [showDemo, setShowDemo] = useState(false)
  // Los AOI técnicos (piloto y área de consulta) se conservan en el código y en
  // el mapa, pero ya no se exponen como filas de la leyenda visible.
  const [showPilotAoi] = useState(false)
  const [showExploratoryAoi] = useState(false)
  const [showReports, setShowReports] = useState(true)
  const [legendOpen, setLegendOpen] = useState(false)
  const [quickLegendOpen, setQuickLegendOpen] = useState(false)
  const [panelTab, setPanelTab] = useState<PanelTab>('layers')
  const [helpTab, setHelpTab] = useState<HelpTab | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [baseLayer, setBaseLayer] = useState<BaseLayer>(readBaseLayerPreference)

  // Estado de autenticación (F5.3/F5.4). El token se lee de localStorage;
  // la app NO se bloquea por ausencia de token: el login solo es necesario
  // para operaciones protegidas (sincronización con backend).
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false
    try {
      return readToken() !== null
    } catch {
      return false
    }
  })

  // Diálogo de login opcional (no bloquea el mapa ni los reportes locales).
  const [showLogin, setShowLogin] = useState(false)

  const handleLogin = useCallback(() => {
    setIsAuthenticated(true)
    setShowLogin(false)
  }, [])

  const handleLogout = useCallback(() => {
    clearToken()
    setIsAuthenticated(false)
    setShowLogin(false)
  }, [clearToken])

  // Estado de reportes comunitarios persistidos en IndexedDB.
  const [reports, setReports] = useState<CommunityReport[]>([])
  const [reportMediaUrls, setReportMediaUrls] = useState<Record<string, string>>({})
  const reportMediaUrlsRef = useRef<Map<string, string>>(new Map())
  const [reportsLoading, setReportsLoading] = useState(true)
  const [reportsLoadErrorKey, setReportsLoadErrorKey] = useState<TranslationKey | null>(
    null,
  )
  const [deleteErrorKey, setDeleteErrorKey] = useState<TranslationKey | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState<ReportFocusRequest | null>(null)

  // Estado del ciclo de sincronización comunitaria (F6).
  const [syncing, setSyncing] = useState(false)
  const [syncFeedback, setSyncFeedback] = useState<{
    key: TranslationKey
    params?: TranslationParams
  } | null>(null)
  const syncLockRef = useRef(false)
  const syncConfigured = useMemo(() => isSyncConfigured(), [])

  // Estado del flujo de creación manual de reporte.
  const [selectingLocation, setSelectingLocation] = useState(false)
  const [draftId, setDraftId] = useState<string | null>(null)
  const [provisionalLocation, setProvisionalLocation] = useState<SelectedLocation | null>(
    null,
  )
  const [savingReport, setSavingReport] = useState(false)
  const [saveErrorKey, setSaveErrorKey] = useState<TranslationKey | null>(null)
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const savingLockRef = useRef(false)
  const focusNonceRef = useRef(0)

  const {
    isOnline,
    baseAvailable,
    reportTileLoad,
    reportTileError,
    resetBaseAvailability,
  } = useOnlineStatus()

  useEffect(() => {
    writeBaseLayerPreference(baseLayer)
  }, [baseLayer])

  const toggleBaseLayer = useCallback(() => {
    const next: BaseLayer = baseLayer === 'osm' ? 'dark' : 'osm'
    // Al volver a OSM se da una oportunidad nueva al servidor de teselas.
    if (next === 'osm') resetBaseAvailability()
    setBaseLayer(next)
  }, [baseLayer, resetBaseAvailability])

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      try {
        const [osmData, demoData, equipData, terrData] = await Promise.all([
          loadOsmDataset(),
          loadDemoDataset(),
          loadEquipmentDataset().catch(() => null),
          loadTerritorialBundle().catch(() => EMPTY_TERRITORIAL),
        ])
        if (cancelled) return
        setOsm(osmData)
        setDemo(demoData)
        setEquipments(equipData)
        setTerritorial(terrData)
        setEquipmentsStatus(equipData ? 'ready' : 'missing')
        setStatus(osmData ? 'ready' : 'no-data')
      } catch {
        if (!cancelled) {
          setStatus('no-data')
          setEquipmentsStatus('missing')
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [])

  const resolveStoreErrorKey = useCallback(
    (err: unknown, fallback: TranslationKey): TranslationKey => {
      if (err instanceof ReportStoreError) {
        return STORE_ERROR_KEYS[err.code]
      }
      return fallback
    },
    [],
  )

  const loadStoredReports = useCallback(async () => {
    setReportsLoading(true)
    setReportsLoadErrorKey(null)
    try {
      const items = await getAllReports()
      setReports(items)
    } catch (err) {
      setReportsLoadErrorKey(resolveStoreErrorKey(err, 'store.error.UNKNOWN'))
    } finally {
      setReportsLoading(false)
    }
  }, [resolveStoreErrorKey])

  useEffect(() => {
    void loadStoredReports()
  }, [loadStoredReports])

  useEffect(() => {
    let cancelled = false
    const loadMedia = async () => {
      const next = new Map<string, string>()
      for (const report of reports) {
        try {
          const media = await getReportMedia(report.id)
          if (media) {
            next.set(
              report.id,
              reportMediaUrlsRef.current.get(report.id) ?? URL.createObjectURL(media.blob),
            )
          }
        } catch {
          // Un archivo dañado no impide leer el reporte.
        }
      }
      if (cancelled) return
      for (const [id, url] of reportMediaUrlsRef.current) {
        if (!next.has(id)) URL.revokeObjectURL(url)
      }
      reportMediaUrlsRef.current = next
      setReportMediaUrls(Object.fromEntries(next))
    }
    void loadMedia()
    return () => {
      cancelled = true
    }
  }, [reports])

  useEffect(() => () => {
    for (const url of reportMediaUrlsRef.current.values()) URL.revokeObjectURL(url)
  }, [])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 6500)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const excludedHydrography = useMemo(
    () =>
      summarizeExcludedHydrography(territorial.hydrography?.features ?? []),
    [territorial.hydrography],
  )

  const territorialStats = useMemo(
    () =>
      computeTerritorialStats({
        osm,
        equipments,
        territorial,
        communityReportCount: reports.length,
      }),
    [osm, equipments, territorial, reports.length],
  )

  const counts = useMemo(() => {
    const acc = {} as Record<HighwayClass, number>
    for (const cls of HIGHWAY_ORDER) acc[cls] = 0
    for (const way of osm?.ways ?? []) acc[way.cls] += 1
    return acc
  }, [osm])

  const toggleClass = useCallback((cls: HighwayClass) => {
    setVisible((prev) => ({ ...prev, [cls]: !prev[cls] }))
  }, [])

  const toggleEquipmentCategory = useCallback((cat: EquipmentCategory) => {
    setEquipmentVisible((prev) => ({ ...prev, [cat]: !prev[cat] }))
  }, [])

  const toggleEducationZone = useCallback((zone: EducationZone) => {
    setEducationZoneVisible((prev) => ({ ...prev, [zone]: !prev[zone] }))
  }, [])

  const toggleTerritorialLayer = useCallback((id: TerritorialLayerId) => {
    setTerritorialVisible((prev) => ({ ...prev, [id]: !prev[id] }))
  }, [])

  const adminCounts = useMemo(() => {
    const cc = territorial.comunasCorregimientos?.features ?? []
    const bv = territorial.barriosVeredas?.features ?? []
    return {
      municipalities: territorial.municipalities?.features.length ?? 0,
      comunas: cc.filter((f) => f.properties?.kind === 'comuna').length,
      corregimientos: cc.filter((f) => f.properties?.kind === 'corregimiento').length,
      barrios: bv.filter((f) => Number(f.properties?.subtipo) === 1).length,
      veredas: bv.filter((f) => Number(f.properties?.subtipo) === 2).length,
      localRoads: territorial.localRoads?.features.length ?? 0,
      hydrography: territorial.hydrography?.features.length ?? 0,
    }
  }, [territorial])

  const startCreateReport = useCallback(() => {
    setFeedback(null)
    setSaveErrorKey(null)
    setDeleteErrorKey(null)
    setProvisionalLocation(null)
    setDraftId(generateReportId())
    setSelectingLocation(true)
    setLegendOpen(false)
  }, [])

  const cancelCreateReport = useCallback(() => {
    if (savingLockRef.current) return
    setSelectingLocation(false)
    setProvisionalLocation(null)
    setDraftId(null)
    setSaveErrorKey(null)
  }, [])

  const handleSelectLocation = useCallback((location: SelectedLocation) => {
    setProvisionalLocation(location)
    setSaveErrorKey(null)
    setDraftId((prev) => prev ?? generateReportId())
  }, [])

  const handleSaveReport = useCallback(
    async ({ type, description, animalContext, animalKind, photo }: {
      type: ReportType
      description: string
      animalContext?: string
      animalKind?: string
      photo?: ReportMediaDraft
    }) => {
      if (savingLockRef.current || !provisionalLocation) return
      const currentDraftId = draftId ?? generateReportId()
      if (!draftId) setDraftId(currentDraftId)

      savingLockRef.current = true
      setSavingReport(true)
      setSaveErrorKey(null)

      try {
        const report = createCommunityReport({
          id: currentDraftId,
          type,
          description,
          animalContext,
          animalKind,
          latitude: provisionalLocation.latitude,
          longitude: provisionalLocation.longitude,
          createdAt: new Date().toISOString(),
        })

        // Solo se actualiza el estado y el marcador definitivo tras transaction.oncomplete.
        const saved = await createReportWithMedia(report, photo)
        setReports((prev) => [saved, ...prev])
        setShowReports(true)
        setSelectedReportId(saved.id)
        setSelectingLocation(false)
        setProvisionalLocation(null)
        setDraftId(null)
        setFeedback({
          kind: 'success',
          key: 'toast.reportSaved',
        })
      } catch (err) {
        setSaveErrorKey(resolveStoreErrorKey(err, 'store.error.WRITE_ERROR'))
        setFeedback({
          kind: 'error',
          key: 'toast.reportSaveFailed',
        })
      } finally {
        savingLockRef.current = false
        setSavingReport(false)
      }
    },
    [draftId, provisionalLocation, resolveStoreErrorKey],
  )

  const handleSelectSavedReport = useCallback((report: CommunityReport) => {
    setShowReports(true)
    setSelectedReportId(report.id)
    focusNonceRef.current += 1
    setFocusRequest({ id: report.id, nonce: focusNonceRef.current })
    if (window.matchMedia('(max-width: 899px)').matches) {
      setLegendOpen(false)
    }
  }, [])

  const handleDeleteSavedReport = useCallback(
    async (id: string) => {
      setDeleteErrorKey(null)
      setDeletingId(id)
      try {
        // Guardar tombstone local antes de borrar, para que la siguiente
        // sincronización suba la eliminación al servidor (cuando exista conexión).
        const report = reports.find((r) => r.id === id)
        if (report?.syncStatus === 'SYNCED') {
          try {
            const deviceId = readOrCreateDeviceId()
            await saveLocalTombstone({
              reportId: id,
              deletedBy: null,
              deletedAt: new Date().toISOString(),
              deviceId,
              version: 1,
            })
          } catch {
            // El tombstone no es crítico: el borrado local sigue adelante.
          }
        }

        await deleteReport(id)
        const mediaUrl = reportMediaUrlsRef.current.get(id)
        if (mediaUrl) URL.revokeObjectURL(mediaUrl)
        reportMediaUrlsRef.current.delete(id)
        setReportMediaUrls(Object.fromEntries(reportMediaUrlsRef.current))
        setReports((prev) => prev.filter((item) => item.id !== id))
        setSelectedReportId((prev) => (prev === id ? null : prev))
      } catch (err) {
        setDeleteErrorKey(resolveStoreErrorKey(err, 'store.error.DELETE_ERROR'))
      } finally {
        setDeletingId(null)
      }
    },
    [reports, resolveStoreErrorKey],
  )

  /**
   * Ciclo de sincronización. Un único ciclo a la vez: la puerta compartida del
   * servicio impide además dos envíos simultáneos del mismo UUID.
   */
  const runSync = useCallback(
    async (trigger: 'auto' | 'manual') => {
      if (syncLockRef.current) return
      syncLockRef.current = true
      setSyncing(true)
      if (trigger === 'manual') setSyncFeedback(null)

      if (!isAuthenticated) {
        syncLockRef.current = false
        setSyncing(false)
        setSyncFeedback({ key: 'sync.authRequired' })
        return
      }

      try {
        const summary = await syncCommunityReports()

        if (!summary.configured) {
          setSyncFeedback({ key: 'sync.unavailable' })
          return
        }
        if (summary.offline) {
          setSyncFeedback({ key: 'sync.offline' })
          return
        }

        if (summary.pushed > 0 || summary.pulled > 0) {
          await loadStoredReports()
        }

        const notSent = summary.conflicts + summary.rejected + summary.failed

        if (notSent > 0 && summary.pushed === 0) {
          setSyncFeedback({ key: 'sync.resultFailed' })
        } else if (notSent > 0) {
          setSyncFeedback({
            key: 'sync.resultPartial',
            params: { pushed: summary.pushed, failed: notSent },
          })
        } else if (summary.pushed > 0) {
          setSyncFeedback({ key: 'sync.resultPushed', params: { count: summary.pushed } })
        } else if (summary.pulled > 0) {
          setSyncFeedback({ key: 'sync.resultPulled', params: { count: summary.pulled } })
        } else {
          setSyncFeedback({ key: 'sync.resultNone' })
        }
      } catch {
        setSyncFeedback({ key: 'sync.resultFailed' })
      } finally {
        syncLockRef.current = false
        setSyncing(false)
      }
    },
    [loadStoredReports],
  )

  // Sincronización automática: al iniciar (si hay red) y al recuperar conexión.
  useEffect(() => {
    if (!isOnline) {
      setSyncFeedback({ key: 'sync.offline' })
      return
    }
    void runSync('auto')
  }, [isOnline, runSync])

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>BAQUIANO</h1>
            <p>{t('header.subtitle')}</p>
          </div>
        </div>
        <div className="header-status">
          <button
            type="button"
            className="btn-help-trigger"
            onClick={() => setHelpTab('guide')}
          >
            {t('help.btn.guide')}
          </button>
          <button
            type="button"
            className="btn-help-trigger"
            onClick={() => setHelpTab('glossary')}
          >
            {t('help.btn.glossary')}
          </button>
          <button
            type="button"
            className="btn-help-trigger btn-ai-trigger"
            onClick={() => setAiOpen((v) => !v)}
            aria-expanded={aiOpen}
            aria-controls="ai-assistant-panel"
          >
            {t('ai.open')}
          </button>
          {isAuthenticated ? (
            <button
              type="button"
              className="btn-help-trigger"
              onClick={handleLogout}
              aria-label={t('auth.btnLogout')}
            >
              {t('auth.btnLogout')}
            </button>
          ) : (
            <button
              type="button"
              className="btn-help-trigger"
              onClick={() => setShowLogin(true)}
              aria-label={t('auth.btnLogin')}
            >
              {t('auth.btnLogin')}
            </button>
          )}
          <LanguageSelector />
          <span className="badge-status">{t('header.statusBadge')}</span>
        </div>
      </header>

      <ConnectionStatus
        isOnline={isOnline}
        baseAvailable={baseLayer === 'osm' ? baseAvailable : null}
      />

      {status === 'no-data' && (
        <div className="notice" role="alert">
          <strong>{t('notice.osmMissingTitle')}</strong>{' '}
          {t('notice.osmMissingBody', { path: '/data/osm-exploratory.json' })}
        </div>
      )}

      <ProvenanceBanner
        loaded={status === 'ready'}
        osmBase={osm?.osmBase ?? null}
        wayCount={osm?.ways.length ?? 0}
        integrityStatus="INTEGRITY_NOT_DEMONSTRATED"
      />

      <div className="safety-notice" role="note">
        <span className="safety-icon" aria-hidden="true">i</span>
        <span className="safety-summary">{t('safety.short')}</span>
        <details className="safety-details">
          <summary>{t('safety.detailsLabel')}</summary>
          <p>{t('safety.details')}</p>
        </details>
      </div>

      <main className="app-main">
        <MapView
          osm={osm}
          equipments={equipments}
          territorial={territorial}
          demo={demo}
          reports={reports}
          visible={visible}
          equipmentVisible={equipmentVisible}
          educationZoneVisible={educationZoneVisible}
          showNeighborEducation={showNeighborEducation}
          territorialVisible={territorialVisible}
          showDemo={showDemo}
          showPilotAoi={showPilotAoi}
          showExploratoryAoi={showExploratoryAoi}
          showReports={showReports}
          reportMediaUrls={reportMediaUrls}
          selectingLocation={selectingLocation}
          provisionalLocation={provisionalLocation}
          focusRequest={focusRequest}
          isOnline={isOnline}
          syncAvailable={syncConfigured}
          baseLayer={baseLayer}
          onSelectLocation={handleSelectLocation}
          onToggleBaseLayer={toggleBaseLayer}
          onTileLoad={reportTileLoad}
          onTileError={reportTileError}
        />

        {selectingLocation && !provisionalLocation && (
          <div className="map-instruction" role="status" aria-live="polite">
            <span>{t('map.selectingInstruction')}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={cancelCreateReport}
            >
              {t('action.cancel')}
            </button>
          </div>
        )}

        {feedback && (
          <div
            className={
              feedback.kind === 'success'
                ? 'map-toast map-toast-success'
                : 'map-toast map-toast-error'
            }
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            <span>{t(feedback.key)}</span>
            <button
              type="button"
              className="map-toast-close"
              onClick={() => setFeedback(null)}
              aria-label={t('action.closeNotice')}
            >
              ✕
            </button>
          </div>
        )}

        {!selectingLocation && (
          <div className="quick-legend-shell">
            <button
              type="button"
              className="quick-legend-btn"
              aria-expanded={quickLegendOpen}
              onClick={() => setQuickLegendOpen((v) => !v)}
            >
              {t('map.quickLegendBtn')}
            </button>
            {quickLegendOpen && (
              <div
                className="quick-legend-card"
                role="region"
                aria-label={t('map.quickLegendTitle')}
              >
                <div className="quick-legend-header">
                  <strong>{t('map.quickLegendTitle')}</strong>
                  <button
                    type="button"
                    className="quick-legend-close"
                    aria-label={t('map.quickLegendClose')}
                    onClick={() => setQuickLegendOpen(false)}
                  >
                    ✕
                  </button>
                </div>
                <ul className="quick-legend-items">
                  <li>
                    <span className="legend-swatch-dot legend-dot-edu-rural" aria-hidden="true" />
                    <span>{t('edu.rural.label')}</span>
                  </li>
                  <li>
                    <span className="legend-swatch-dot legend-dot-edu-urban" aria-hidden="true" />
                    <span>{t('edu.urban.label')}</span>
                  </li>
                  <li>
                    <span className="legend-swatch-dot legend-dot-equip-health" aria-hidden="true" />
                    <span>{t('equip.health.label')}</span>
                  </li>
                  <li>
                    <span className="legend-swatch-dot legend-dot-equip-ford" aria-hidden="true" />
                    <span>{t('equip.ford.label')}</span>
                  </li>
                  <li>
                    <span className="legend-swatch-dot legend-dot-report" aria-hidden="true" />
                    <span>{t('panel.layerReportsLabel')}</span>
                  </li>
                </ul>
              </div>
            )}
          </div>
        )}

        {!selectingLocation && (
          <button
            type="button"
            className="fab-create-report"
            onClick={startCreateReport}
          >
            <span aria-hidden="true">+</span>
            <span>{t('action.createReport')}</span>
          </button>
        )}

        {selectingLocation && provisionalLocation && draftId && (
          <ReportForm
            draftId={draftId}
            location={provisionalLocation}
            saving={savingReport}
            saveError={saveErrorKey ? t(saveErrorKey) : null}
            onSave={handleSaveReport}
            onCancel={cancelCreateReport}
          />
        )}

        <AiAssistantPanel
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          stats={territorialStats}
          reports={reports}
          isOnline={isOnline}
          apiConfigured={syncConfigured}
        />

        <div className={legendOpen ? 'legend-shell is-open' : 'legend-shell'}>
          <button
            type="button"
            className="legend-toggle"
            onClick={() => setLegendOpen((v) => !v)}
            aria-expanded={legendOpen}
          >
            {legendOpen
              ? t('panel.hide')
              : t('panel.showMobile', { count: formatNumber(reports.length) })}
          </button>

          <div className="panel-tabs" role="tablist" aria-label={t('panel.tabsAria')}>
            <button
              type="button"
              role="tab"
              id="tab-layers"
              aria-selected={panelTab === 'layers'}
              aria-controls="panel-layers"
              className={panelTab === 'layers' ? 'panel-tab is-active' : 'panel-tab'}
              onClick={() => setPanelTab('layers')}
            >
              {t('panel.tabLayers')}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-reports"
              aria-selected={panelTab === 'reports'}
              aria-controls="panel-reports"
              className={panelTab === 'reports' ? 'panel-tab is-active' : 'panel-tab'}
              onClick={() => setPanelTab('reports')}
            >
              {t('panel.tabReports', { count: formatNumber(reports.length) })}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-stats"
              aria-selected={panelTab === 'stats'}
              aria-controls="panel-stats"
              className={panelTab === 'stats' ? 'panel-tab is-active' : 'panel-tab'}
              onClick={() => setPanelTab('stats')}
            >
              {t('panel.tabStats')}
            </button>
          </div>

          <div
            id="panel-layers"
            role="tabpanel"
            aria-labelledby="tab-layers"
            hidden={panelTab !== 'layers'}
            className="panel-body"
          >
            <section className="extra-layers group-top" aria-label={t('group.admin.title')}>
              <h3 className="legend-subtitle">{t('group.admin.title')}</h3>
              <p className="legend-note">{t('group.admin.note')}</p>
              <ul className="legend-list">
                {(
                  [
                    ['municipalities', 'terr.municipalities.label', 'terr.municipalities.hint'],
                    ['comunas', 'terr.comunas.label', 'terr.comunas.hint'],
                    ['corregimientos', 'terr.corregimientos.label', 'terr.corregimientos.hint'],
                    ['barrios', 'terr.barrios.label', 'terr.barrios.hint'],
                    ['veredas', 'terr.veredas.label', 'terr.veredas.hint'],
                  ] as const
                ).map(([id, labelKey, hintKey]) => {
                  const count = adminCounts[id]
                  return (
                    <li key={id}>
                      <label className="legend-item">
                        <input
                          type="checkbox"
                          checked={territorialVisible[id]}
                          onChange={() => toggleTerritorialLayer(id)}
                          disabled={count === 0}
                        />
                        <span
                          className="legend-swatch"
                          style={territorialSwatchStyle(id)}
                          aria-hidden="true"
                        />
                        <span className="legend-text">
                          <span className="legend-label">{t(labelKey)}</span>
                          <span className="legend-hint">
                            {count === 0 ? t('terr.unavailable') : t(hintKey)}
                          </span>
                        </span>
                        <span className="legend-count">{formatNumber(count)}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="extra-layers" aria-label={t('group.networks.title')}>
              <h3 className="legend-subtitle">{t('group.networks.title')}</h3>
              <p className="legend-note">{t('group.networks.note')}</p>
              <ul className="legend-list">
                {(
                  [
                    ['localRoads', 'terr.localRoads.label', 'terr.localRoads.hint'],
                    ['hydrography', 'terr.hydrography.label', 'terr.hydrography.hint'],
                  ] as const
                ).map(([id, labelKey, hintKey]) => {
                  const count = adminCounts[id]
                  return (
                    <li key={id}>
                      <label className="legend-item">
                        <input
                          type="checkbox"
                          checked={territorialVisible[id]}
                          onChange={() => toggleTerritorialLayer(id)}
                          disabled={count === 0}
                        />
                        <span
                          className="legend-swatch"
                          style={territorialSwatchStyle(id)}
                          aria-hidden="true"
                        />
                        <span className="legend-text">
                          <span className="legend-label">{t(labelKey)}</span>
                          <span className="legend-hint">
                            {count === 0 ? t('terr.unavailable') : t(hintKey)}
                          </span>
                        </span>
                        <span className="legend-count">{formatNumber(count)}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {excludedHydrography.excludedCount > 0 && (
                <p className="legend-note" role="status">
                  {t('terr.hydrography.excludedNote', {
                    count: formatNumber(excludedHydrography.excludedCount),
                    attrs:
                      excludedHydrography.observedAttributes.join(', ') || '—',
                  })}
                </p>
              )}
            </section>

            <Legend
              visible={visible}
              onToggle={toggleClass}
              showDemo={showDemo}
              onToggleDemo={() => setShowDemo((v) => !v)}
              counts={counts}
              demoCount={demo.length}
            />

            <section className="extra-layers" aria-label={t('group.equipments.title')}>
              <h3 className="legend-subtitle">{t('group.equipments.title')}</h3>
              <p className="legend-note">{t('group.equipments.note')}</p>
              <div className="coverage-notice" role="note">
                <p>{t('panel.equipmentsNote')}</p>
                {equipments && (
                  <p>
                    {t('panel.coverageMeta', {
                      bbox: equipments.educationBbox
                        ? `${equipments.educationBbox.south},${equipments.educationBbox.west},${equipments.educationBbox.north},${equipments.educationBbox.east}`
                        : `${equipments.bbox.south},${equipments.bbox.west},${equipments.bbox.north},${equipments.bbox.east}`,
                      date: equipments.educationOsmBase ?? equipments.osmBase ?? t('banner.meta.osmBaseMissing'),
                    })}
                  </p>
                )}
                <p>{t('panel.coverageEduDate')}</p>
                {(equipments?.missingGeometryCount ?? 0) > 0 && (
                  <p>{t('panel.coverageMissingGeom')}</p>
                )}
                <ul className="coverage-states">
                  <li>{t('panel.coverageStateWithData')}</li>
                  <li>{t('panel.coverageStateEmpty')}</li>
                  <li>{t('panel.coverageStateOutside')}</li>
                </ul>
              </div>
              {equipmentsStatus === 'missing' ? (
                <p className="legend-note">{t('panel.equipmentsUnavailable')}</p>
              ) : (
                <ul className="legend-list">
                  {territorial.educationClassification
                    ? (
                      <>
                        {EDUCATION_ZONES.map((zone) => {
                          const medCounts = territorial.educationClassification?.medellinCounts
                          const count = medCounts
                            ? medCounts[zone]
                            : (territorial.educationClassification?.counts[zone] ?? 0)
                          return (
                            <li key={zone}>
                              <label className="legend-item">
                                <input
                                  type="checkbox"
                                  checked={educationZoneVisible[zone]}
                                  onChange={() => toggleEducationZone(zone)}
                                  disabled={count === 0}
                                />
                                <span
                                  className="legend-swatch-dot"
                                  style={{
                                    background:
                                      EQUIPMENT_PALETTE[
                                        zone === 'rural'
                                          ? 'educationRural'
                                          : zone === 'urban'
                                            ? 'educationUrban'
                                            : 'educationUnclassified'
                                      ].fill,
                                    border: `2px ${zone === 'unclassified' ? 'dashed' : 'solid'} ${
                                      EQUIPMENT_PALETTE[
                                        zone === 'rural'
                                          ? 'educationRural'
                                          : zone === 'urban'
                                            ? 'educationUrban'
                                            : 'educationUnclassified'
                                      ].border
                                    }`,
                                    borderRadius: zone === 'unclassified' ? '3px' : '50%',
                                  }}
                                  aria-hidden="true"
                                />
                                <span className="legend-text">
                                  <span className="legend-label">
                                    {t(EDU_ZONE_LABEL_KEYS[zone])}
                                    {zone === 'unclassified' && (
                                      <InfoHint
                                        topic={t('help.hint.unclassifiedTitle')}
                                        body={t('help.hint.unclassifiedBody')}
                                      />
                                    )}
                                  </span>
                                  <span className="legend-hint">{t(EDU_ZONE_HINT_KEYS[zone])}</span>
                                </span>
                                <span className="legend-count">{formatNumber(count)}</span>
                              </label>
                            </li>
                          )
                        })}
                        {(territorial.educationClassification.outsideMedellinCount ?? 0) > 0 && (
                          <li>
                            <label className="legend-item">
                              <input
                                type="checkbox"
                                checked={showNeighborEducation}
                                onChange={() => setShowNeighborEducation((v) => !v)}
                              />
                              <span
                                className="legend-swatch-dot legend-dot-edu-neighbor"
                                aria-hidden="true"
                              />
                              <span className="legend-text">
                                <span className="legend-label">{t('edu.neighbor.label')}</span>
                                <span className="legend-hint">{t('edu.neighbor.hint')}</span>
                              </span>
                              <span className="legend-count">
                                {formatNumber(
                                  territorial.educationClassification.outsideMedellinCount ?? 0,
                                )}
                              </span>
                            </label>
                          </li>
                        )}
                      </>
                    )
                    : (
                      <li>
                        <label className="legend-item">
                          <input
                            type="checkbox"
                            checked={equipmentVisible.education}
                            onChange={() => toggleEquipmentCategory('education')}
                            disabled={(equipments?.categoryCounts.education ?? 0) === 0}
                          />
                          <span
                            className="legend-swatch-dot legend-dot-equip-education"
                            aria-hidden="true"
                          />
                          <span className="legend-text">
                            <span className="legend-label">{t(EQUIP_LABEL_KEYS.education)}</span>
                            <span className="legend-hint">{t(EQUIP_HINT_KEYS.education)}</span>
                          </span>
                          <span className="legend-count">
                            {formatNumber(equipments?.categoryCounts.education ?? 0)}
                          </span>
                        </label>
                      </li>
                    )}

                  {(['health', 'bridge', 'ford'] as const).map((cat) => {
                    const count = equipments?.categoryCounts[cat] ?? 0
                    return (
                      <li key={cat}>
                        <label className="legend-item">
                          <input
                            type="checkbox"
                            checked={equipmentVisible[cat]}
                            onChange={() => toggleEquipmentCategory(cat)}
                            disabled={count === 0}
                          />
                          <span
                            className={`legend-swatch-dot legend-dot-equip-${cat}`}
                            aria-hidden="true"
                          />
                          <span className="legend-text">
                            <span className="legend-label">{t(EQUIP_LABEL_KEYS[cat])}</span>
                            <span className="legend-hint">
                              {count === 0 && equipmentsStatus === 'ready'
                                ? t('panel.equipmentsEmpty')
                                : t(EQUIP_HINT_KEYS[cat])}
                            </span>
                          </span>
                          <span className="legend-count">{formatNumber(count)}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="extra-layers" aria-label={t('panel.extraLayersAria')}>
              <h3 className="legend-subtitle">{t('panel.extraLayersTitle')}</h3>
              <ul className="legend-list">
                <li>
                  <label className="legend-item">
                    <input
                      type="checkbox"
                      checked={showReports}
                      onChange={() => setShowReports((v) => !v)}
                    />
                    <span className="legend-swatch-dot legend-dot-report" aria-hidden="true" />
                    <span className="legend-text">
                      <span className="legend-label">
                        {t('panel.layerReportsLabel')}
                        <InfoHint
                          topic={t('help.hint.reportTitle')}
                          body={t('help.hint.reportBody')}
                        />
                      </span>
                      <span className="legend-hint">{t('panel.layerReportsHint')}</span>
                    </span>
                    <span className="legend-count">{formatNumber(reports.length)}</span>
                  </label>
                </li>
              </ul>
            </section>
          </div>

          <div
            id="panel-reports"
            role="tabpanel"
            aria-labelledby="tab-reports"
            hidden={panelTab !== 'reports'}
            className="panel-body"
          >
            <ReportList
              reports={reports}
              loading={reportsLoading}
              loadError={reportsLoadErrorKey ? t(reportsLoadErrorKey) : null}
              deleteError={
                deleteErrorKey
                  ? t('store.error.DELETE_PREFIX', { detail: t(deleteErrorKey) })
                  : null
              }
              deletingId={deletingId}
              selectedReportId={selectedReportId}
              syncing={syncing}
              syncAvailable={syncConfigured}
              syncMessage={syncFeedback ? t(syncFeedback.key, syncFeedback.params) : null}
              reportMediaUrls={reportMediaUrls}
              onSyncNow={() => void runSync('manual')}
              onSelectReport={handleSelectSavedReport}
              onDeleteReport={handleDeleteSavedReport}
              onRetryLoad={() => void loadStoredReports()}
              onStartCreate={startCreateReport}
            />
          </div>

          <div
            id="panel-stats"
            role="tabpanel"
            aria-labelledby="tab-stats"
            hidden={panelTab !== 'stats'}
            className="panel-body"
          >
            <StatsPanel
              stats={territorialStats}
              loading={status === 'loading'}
              osmError={status === 'no-data'}
            />
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <span>
          {baseLayer === 'osm'
            ? isOnline
              ? t('footer.osmOnline')
              : t('footer.osmOffline')
            : t('footer.darkManual')}
        </span>
        <span>{t('footer.attribution')}</span>
      </footer>
      <HelpModal
        open={helpTab !== null}
        initialTab={helpTab ?? 'guide'}
        onClose={() => setHelpTab(null)}
      />
      {showLogin && (
        <LoginForm
          onLogin={handleLogin}
          onClose={() => setShowLogin(false)}
        />
      )}
    </div>
  )
}
