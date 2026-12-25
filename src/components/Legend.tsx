import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'
import { CARTOGRAPHY_STYLES } from '../lib/cartography'
import { CLASS_STYLES, HIGHWAY_ORDER, type HighwayClass } from '../lib/classify'

const HIGHWAY_LABEL_KEYS: Record<HighwayClass, TranslationKey> = {
  track: 'highway.track.label',
  path: 'highway.path.label',
  bridleway: 'highway.bridleway.label',
  unclassified: 'highway.unclassified.label',
  footway: 'highway.footway.label',
  steps: 'highway.steps.label',
}

const HIGHWAY_HINT_KEYS: Record<HighwayClass, TranslationKey> = {
  track: 'highway.track.hint',
  path: 'highway.path.hint',
  bridleway: 'highway.bridleway.hint',
  unclassified: 'highway.unclassified.hint',
  footway: 'highway.footway.hint',
  steps: 'highway.steps.hint',
}

interface Props {
  visible: Record<HighwayClass, boolean>
  onToggle: (cls: HighwayClass) => void
  showDemo: boolean
  onToggleDemo: () => void
  counts: Record<HighwayClass, number>
  demoCount: number
}

export default function Legend({
  visible,
  onToggle,
  showDemo,
  onToggleDemo,
  counts,
  demoCount,
}: Props) {
  const { t, formatNumber } = useI18n()

  return (
    <section className="legend" aria-label={t('legend.ariaLabel')}>
      <h2 className="legend-title">{t('legend.title')}</h2>

      <p className="legend-note">
        {t('legend.noteStart')} <strong>{t('legend.noteStrong')}</strong>{' '}
        {t('legend.noteEnd')}
      </p>

      <ul className="legend-list">
        {HIGHWAY_ORDER.map((cls) => {
          const s = CLASS_STYLES[cls]
          const n = counts[cls] ?? 0
          return (
            <li key={cls}>
              <label className="legend-item">
                <input
                  type="checkbox"
                  checked={visible[cls]}
                  onChange={() => onToggle(cls)}
                  disabled={n === 0}
                />
                <span
                  className="legend-swatch"
                  style={{
                    background: s.dashArray ? 'transparent' : s.color,
                    borderColor: s.color,
                    borderStyle: s.dashArray ? 'dashed' : 'solid',
                  }}
                  aria-hidden="true"
                />
                <span className="legend-text">
                  <span className="legend-label">{t(HIGHWAY_LABEL_KEYS[cls])}</span>
                  <span className="legend-hint">{t(HIGHWAY_HINT_KEYS[cls])}</span>
                </span>
                <span className="legend-count">{formatNumber(n)}</span>
              </label>
            </li>
          )
        })}
      </ul>

      <h3 className="legend-subtitle">{t('legend.hydroSymbologyTitle')}</h3>

      <ul className="legend-list">
        <li>
          <div className="legend-item legend-item-static">
            <span
              className="legend-swatch"
              style={{
                borderColor: CARTOGRAPHY_STYLES.hydrographyPrimary.color,
                borderTopWidth: `${CARTOGRAPHY_STYLES.hydrographyPrimary.weight}px`,
                borderStyle: 'solid',
              }}
              aria-hidden="true"
            />
            <span className="legend-text">
              <span className="legend-label">{t('legend.hydroPrimaryLabel')}</span>
              <span className="legend-hint">{t('legend.hydroPrimaryHint')}</span>
            </span>
          </div>
        </li>
        <li>
          <div className="legend-item legend-item-static">
            <span
              className="legend-swatch"
              style={{
                borderColor: CARTOGRAPHY_STYLES.hydrographySecondary.color,
                borderTopWidth: `${CARTOGRAPHY_STYLES.hydrographySecondary.weight}px`,
                borderStyle: 'solid',
              }}
              aria-hidden="true"
            />
            <span className="legend-text">
              <span className="legend-label">{t('legend.hydroSecondaryLabel')}</span>
              <span className="legend-hint">{t('legend.hydroSecondaryHint')}</span>
            </span>
          </div>
        </li>
        <li>
          <div className="legend-item legend-item-static">
            <span
              className="legend-swatch legend-swatch-poly"
              style={{
                borderColor: CARTOGRAPHY_STYLES.hydrographyWaterBodyPolygon.color,
                backgroundColor: `rgba(56, 189, 248, ${CARTOGRAPHY_STYLES.hydrographyWaterBodyPolygon.fillOpacity})`,
              }}
              aria-hidden="true"
            />
            <span className="legend-text">
              <span className="legend-label">{t('legend.hydroWaterBodyLabel')}</span>
              <span className="legend-hint">{t('legend.hydroWaterBodyHint')}</span>
            </span>
          </div>
        </li>
      </ul>

      <h3 className="legend-subtitle">{t('legend.provenanceTitle')}</h3>

      <ul className="legend-list">
        <li>
          <div className="legend-item legend-item-static">
            <span className="legend-swatch legend-swatch-imported" aria-hidden="true" />
            <span className="legend-text">
              <span className="legend-label">{t('legend.prov1Label')}</span>
              <span className="legend-hint">{t('legend.prov1Hint')}</span>
            </span>
          </div>
        </li>
        <li>
          <div className="legend-item legend-item-static">
            <span className="legend-swatch legend-swatch-unverified" aria-hidden="true" />
            <span className="legend-text">
              <span className="legend-label">{t('legend.prov3Label')}</span>
              <span className="legend-hint">{t('legend.prov3Hint')}</span>
            </span>
          </div>
        </li>
        <li>
          <label className="legend-item">
            <input type="checkbox" checked={showDemo} onChange={onToggleDemo} />
            <span className="legend-swatch legend-swatch-demo" aria-hidden="true" />
            <span className="legend-text">
              <span className="legend-label">{t('legend.prov2Label')}</span>
              <span className="legend-hint">{t('legend.prov2Hint')}</span>
            </span>
            <span className="legend-count">{formatNumber(demoCount)}</span>
          </label>
        </li>
      </ul>
    </section>
  )
}
