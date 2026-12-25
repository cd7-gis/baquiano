import { useState } from 'react'
import { type CommunityReport, type ReportType, type AnimalContext } from '../domain/communityReport'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'
import { isSynced } from '../lib/reportSync'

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

interface Props {
  reports: CommunityReport[]
  loading: boolean
  loadError: string | null
  deleteError: string | null
  deletingId: string | null
  selectedReportId: string | null
  syncing: boolean
  syncAvailable: boolean
  syncMessage: string | null
  reportMediaUrls: Record<string, string>
  onSyncNow: () => void
  onSelectReport: (report: CommunityReport) => void
  onDeleteReport: (id: string) => Promise<void>
  onRetryLoad: () => void
  onStartCreate: () => void
}

export default function ReportList({
  reports,
  loading,
  loadError,
  deleteError,
  deletingId,
  selectedReportId,
  syncing,
  syncAvailable,
  syncMessage,
  reportMediaUrls,
  onSyncNow,
  onSelectReport,
  onDeleteReport,
  onRetryLoad,
  onStartCreate,
}: Props) {
  const { t, formatDate, formatNumber } = useI18n()
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

  const handleConfirmDelete = async (id: string) => {
    await onDeleteReport(id)
    setConfirmingId((prev) => (prev === id ? null : prev))
  }

  return (
    <section className="report-list-section" aria-labelledby="saved-reports-title">
      <div className="report-list-header">
        <h2 id="saved-reports-title" className="legend-title">
          {t('list.title')}
        </h2>
        <span
          className="report-total-badge"
          aria-label={t('list.totalAria', { count: reports.length })}
        >
          {formatNumber(reports.length)}
        </span>
      </div>

      <p className="legend-note">
        {t('list.noteStart')} <strong>{t('list.noteStrong')}</strong>{' '}
        {t('list.noteEnd')}
      </p>

      <div className="sync-bar" role="group" aria-label={t('sync.title')}>
        <div className="sync-bar-text">
          <strong>{t('sync.title')}</strong>
          <span>{syncMessage ?? (syncAvailable ? t('sync.note') : t('sync.unavailable'))}</span>
          <span className="sync-bar-note">{t('sync.statusNote')}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm sync-bar-btn"
          onClick={onSyncNow}
          disabled={syncing}
          aria-busy={syncing}
        >
          {syncing ? t('sync.running') : t('sync.button')}
        </button>
      </div>

      {deleteError && (
        <div className="form-error report-inline-error" role="alert">
          {deleteError}
        </div>
      )}

      {loading ? (
        <div className="report-state-box" role="status">
          {t('list.loading')}
        </div>
      ) : loadError ? (
        <div className="form-error report-inline-error" role="alert">
          <strong>{t('list.loadErrorTitle')}</strong>
          <div className="form-error-detail">{loadError}</div>
          <button
            type="button"
            className="btn btn-secondary btn-sm report-retry-btn"
            onClick={onRetryLoad}
          >
            {t('action.retry')}
          </button>
        </div>
      ) : reports.length === 0 ? (
        <div className="report-state-box">
          <p className="report-empty-title">{t('list.emptyTitle')}</p>
          <p className="report-empty-text">{t('list.emptyText')}</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onStartCreate}
          >
            {t('action.createReport')}
          </button>
        </div>
      ) : (
        <ul className="report-list">
          {reports.map((report) => {
            const isSelected = selectedReportId === report.id
            const isConfirming = confirmingId === report.id
            const isDeleting = deletingId === report.id

            return (
              <li
                key={report.id}
                className={isSelected ? 'report-card is-selected' : 'report-card'}
              >
                <div className="report-card-top">
                  <span className="report-card-type">
                    {t(REPORT_TYPE_KEYS[report.type])}
                  </span>
                </div>

                <p className="report-card-date">{formatDate(report.createdAt)}</p>

                <p className="report-card-desc">
                  {report.description ?? (
                    <span className="report-card-no-desc">{t('list.noDesc')}</span>
                  )}
                </p>

                {report.type === 'ANIMAL_ON_PATH' && (
                  <div className="report-animal-details">
                    <strong>{t('popup.report.animalContextLabel')}:</strong>{' '}
                    {report.animalContext
                      ? t(ANIMAL_CONTEXT_KEYS[report.animalContext])
                      : t('animalContext.unspecified')}
                    {report.animalKind && (
                      <>
                        <br />
                        <strong>{t('popup.report.animalKindLabel')}:</strong> {report.animalKind}
                      </>
                    )}
                  </div>
                )}

                {reportMediaUrls[report.id] && (
                  <img
                    className="report-photo-thumb"
                    src={reportMediaUrls[report.id]}
                    alt={t('popup.report.photoAlt')}
                    loading="lazy"
                  />
                )}

                <div className="report-card-tags">
                  <span className="report-tag">
                    {isSynced(report)
                      ? t('sync.tagSynced')
                      : syncAvailable
                        ? t('sync.statusPendingLocal')
                        : t('list.tagDevice')}
                  </span>
                  <span className="report-tag report-tag-unverified">
                    {t('list.tagUnverified')}
                  </span>
                </div>

                {isConfirming ? (
                  <div
                    className="report-confirm-box"
                    role="group"
                    aria-label={t('list.confirmAria')}
                  >
                    <p>{t('list.confirmQuestion')}</p>
                    <div className="report-confirm-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setConfirmingId(null)}
                        disabled={isDeleting}
                      >
                        {t('action.cancel')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleConfirmDelete(report.id)}
                        disabled={isDeleting}
                      >
                        {isDeleting ? t('action.deleting') : t('action.confirm')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="report-card-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onSelectReport(report)}
                      disabled={isDeleting}
                    >
                      {t('action.centerMap')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() => setConfirmingId(report.id)}
                      disabled={isDeleting}
                    >
                      {t('action.delete')}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
