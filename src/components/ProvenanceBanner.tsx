import { useI18n } from '../i18n/I18nContext'

interface Props {
  loaded: boolean
  osmBase: string | null
  wayCount: number
  integrityStatus: string
}

export default function ProvenanceBanner({
  loaded,
  osmBase,
  wayCount,
  integrityStatus,
}: Props) {
  const { t, formatNumber } = useI18n()

  const integrityLabel = !loaded
    ? t('banner.meta.integrityNA')
    : integrityStatus === 'INTEGRITY_NOT_DEMONSTRATED'
      ? t('banner.meta.integrityNotDemonstrated')
      : integrityStatus

  return (
    <section className="banner" role="status" aria-live="polite">
      <div className="banner-head">
        <span className="banner-dot" aria-hidden="true" />
        <h2>{t('banner.title')}</h2>
      </div>

      <p className="banner-summary">
        {t('banner.bodyStart')} <strong>OpenStreetMap</strong> {t('banner.bodyMid')}{' '}
        <strong>{t('banner.bodyStrong')}</strong> {t('banner.bodyEnd')}
      </p>

      <p className="banner-note">{t('banner.note')}</p>

      <details className="banner-details">
        <summary>{t('banner.provenanceTitle')}</summary>
        <dl className="banner-meta">
        <div>
          <dt>{t('banner.meta.source')}</dt>
          <dd>{t('banner.meta.sourceValue')}</dd>
        </div>
        <div>
          <dt>{t('banner.meta.osmBase')}</dt>
          <dd>
            {loaded
              ? (osmBase ?? t('banner.meta.osmBaseMissing'))
              : t('banner.meta.notLoaded')}
          </dd>
        </div>
        <div>
          <dt>{t('banner.meta.elements')}</dt>
          <dd>{loaded ? formatNumber(wayCount) : formatNumber(0)}</dd>
        </div>
        <div>
          <dt>{t('banner.meta.integrity')}</dt>
          <dd className="banner-integrity">{integrityLabel}</dd>
        </div>
        <div>
          <dt>{t('banner.meta.queryArea')}</dt>
          <dd>{t('banner.meta.queryAreaValue')}</dd>
        </div>
        </dl>
      </details>
    </section>
  )
}
