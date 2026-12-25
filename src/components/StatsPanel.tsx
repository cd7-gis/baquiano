import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'
import type { StatHighwayClass, TerritorialStatsSummary } from '../lib/networkStats'

const HIGHWAY_LABEL_KEYS: Record<StatHighwayClass, TranslationKey> = {
  track: 'highway.track.label',
  path: 'highway.path.label',
  bridleway: 'highway.bridleway.label',
  unclassified: 'highway.unclassified.label',
  footway: 'highway.footway.label',
  steps: 'highway.steps.label',
}

interface Props {
  stats: TerritorialStatsSummary
  loading?: boolean
  osmError?: boolean
}

export default function StatsPanel({
  stats,
  loading = false,
  osmError = false,
}: Props) {
  const { t, formatNumber } = useI18n()
  const { osmRoads, equipments, territorialContext, communityReports } = stats

  return (
    <section className="stats-panel" aria-labelledby="stats-panel-title">
      <h2 id="stats-panel-title" className="legend-title">
        {t('stats.title')}
      </h2>
      <p className="legend-note">{t('stats.intro')}</p>

      {loading && (
        <div className="report-state-box" role="status">
          {t('stats.loading')}
        </div>
      )}

      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.scopesTitle')}</h3>
        <ul className="stats-scope-list">
          <li>{t('stats.scope.medellin')}</li>
          <li>{t('stats.scope.sap')}</li>
          <li>{t('stats.scope.elSalado')}</li>
          <li>{t('stats.scope.aoi')}</li>
        </ul>
      </div>

      {/* Bloque 1: Caminos OSM */}
      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.roads.title')}</h3>
        {osmError ? (
          <p className="form-error" role="alert">
            {t('stats.osmError')}
          </p>
        ) : !osmRoads.available ? (
          <p className="legend-note">{t('stats.roads.unavailable')}</p>
        ) : (
          <>
            <div className="stats-kpis">
              <div className="stats-kpi">
                <span className="stats-kpi-val">{formatNumber(osmRoads.totalWays)}</span>
                <span className="stats-kpi-lbl">{t('stats.roads.totalWays')}</span>
              </div>
              <div className="stats-kpi">
                <span className="stats-kpi-val">
                  {formatNumber(osmRoads.totalLengthKm, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  km
                </span>
                <span className="stats-kpi-lbl">{t('stats.roads.totalLength')}</span>
              </div>
            </div>

            <h4 className="stats-subhead">{t('stats.roads.byClassTitle')}</h4>
            <ul className="stats-rows">
              {osmRoads.byClass.map((row) => (
                <li key={row.cls} className="stats-row-block">
                  <div className="stats-row">
                    <span className="stats-row-name">{t(HIGHWAY_LABEL_KEYS[row.cls])}</span>
                    <span className="stats-row-val">
                      {formatNumber(row.count)} · {formatNumber(row.lengthKm)} km (
                      {formatNumber(row.lengthPct)}%)
                    </span>
                  </div>
                  <div className="stats-bar-track" aria-hidden="true">
                    <div
                      className="stats-bar-fill"
                      style={{ width: `${Math.min(100, Math.max(0, row.lengthPct))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <h4 className="stats-subhead">{t('stats.roads.attributesTitle')}</h4>
            <ul className="stats-rows">
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.roads.withName')}</span>
                <span className="stats-row-val">
                  {formatNumber(osmRoads.withNameCount)} ({formatNumber(osmRoads.withNamePct)}%)
                </span>
              </li>
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.roads.withSurface')}</span>
                <span className="stats-row-val">
                  {formatNumber(osmRoads.withSurfaceCount)} ({formatNumber(osmRoads.withSurfacePct)}%)
                </span>
              </li>
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.roads.withAccess')}</span>
                <span className="stats-row-val">
                  {formatNumber(osmRoads.withAccessCount)} ({formatNumber(osmRoads.withAccessPct)}%)
                </span>
              </li>
            </ul>
            <p className="stats-warn">{t('stats.roads.attrWarning')}</p>

            <dl className="stats-meta">
              <div>
                <dt>{t('stats.meta.source')}</dt>
                <dd>OpenStreetMap (ODbL 1.0)</dd>
              </div>
              <div>
                <dt>{t('stats.meta.date')}</dt>
                <dd>{osmRoads.osmBase ?? t('stats.unavailable')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.scope')}</dt>
                <dd>{t('stats.roads.metaScope')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.method')}</dt>
                <dd>{t('stats.roads.metaMethod')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.unit')}</dt>
                <dd>{t('stats.roads.metaUnit')}</dd>
              </div>
            </dl>
          </>
        )}
      </div>

      {/* Bloque 2: Equipamientos y cruces OSM */}
      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.equip.title')}</h3>
        {!equipments.available ? (
          <p className="legend-note">{t('stats.equip.unavailable')}</p>
        ) : (
          <>
            <ul className="stats-rows">
              {equipments.educationRural !== null && (
                <>
                  {equipments.educationMedellinTotal !== null && (
                    <li className="stats-row">
                      <span className="stats-row-name">{t('stats.equip.eduMedellinTotal')}</span>
                      <span className="stats-row-val">
                        {formatNumber(equipments.educationMedellinTotal)}
                      </span>
                    </li>
                  )}
                  <li className="stats-row">
                    <span className="stats-row-name">{t('stats.equip.eduRural')}</span>
                    <span className="stats-row-val">
                      {formatNumber(equipments.educationRural)}
                    </span>
                  </li>
                  <li className="stats-row">
                    <span className="stats-row-name">{t('stats.equip.eduUrban')}</span>
                    <span className="stats-row-val">
                      {formatNumber(equipments.educationUrban ?? 0)}
                    </span>
                  </li>
                  <li className="stats-row">
                    <span className="stats-row-name">{t('stats.equip.eduUnclassified')}</span>
                    <span className="stats-row-val">
                      {formatNumber(equipments.educationUnclassified ?? 0)}
                    </span>
                  </li>
                  {equipments.educationOutsideMedellin !== null && (
                    <li className="stats-row">
                      <span className="stats-row-name">{t('stats.equip.eduOutside')}</span>
                      <span className="stats-row-val">
                        {formatNumber(equipments.educationOutsideMedellin)}
                      </span>
                    </li>
                  )}
                  {equipments.missingGeometryCount > 0 && (
                    <li className="stats-row">
                      <span className="stats-row-name">{t('stats.equip.missingGeom')}</span>
                      <span className="stats-row-val">
                        {formatNumber(equipments.missingGeometryCount)}
                      </span>
                    </li>
                  )}
                </>
              )}
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.equip.health')}</span>
                <span className="stats-row-val">{formatNumber(equipments.health)}</span>
              </li>
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.equip.bridges')}</span>
                <span className="stats-row-val">{formatNumber(equipments.bridges)}</span>
              </li>
              <li className="stats-row">
                <span className="stats-row-name">{t('stats.equip.fords')}</span>
                <span className="stats-row-val">{formatNumber(equipments.fords)}</span>
              </li>
            </ul>

            {equipments.sapEducationRural !== null && (
              <p className="stats-note">
                {t('stats.equip.sapNote', {
                  rural: formatNumber(equipments.sapEducationRural),
                  unclassified: formatNumber(equipments.sapEducationUnclassified ?? 0),
                })}
              </p>
            )}
            <p className="stats-warn">{t('stats.equip.warning')}</p>

            <dl className="stats-meta">
              <div>
                <dt>{t('stats.meta.source')}</dt>
                <dd>OpenStreetMap + GeoMedellín</dd>
              </div>
              <div>
                <dt>{t('stats.meta.date')}</dt>
                <dd>{t('stats.equip.metaDateEdu')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.scope')}</dt>
                <dd>{t('stats.equip.metaScope')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.method')}</dt>
                <dd>{t('stats.equip.metaMethod')}</dd>
              </div>
              <div>
                <dt>{t('stats.meta.unit')}</dt>
                <dd>{t('stats.equip.metaUnit')}</dd>
              </div>
            </dl>
          </>
        )}
      </div>

      {/* Bloque 3: Contexto territorial local */}
      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.context.title')}</h3>
        <ul className="stats-rows">
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.mpios')}</span>
            <span className="stats-row-val">
              {territorialContext.municipalitiesCount !== null
                ? formatNumber(territorialContext.municipalitiesCount)
                : t('stats.unavailable')}
            </span>
          </li>
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.comunasCorr')}</span>
            <span className="stats-row-val">
              {territorialContext.comunasCount !== null
                ? `${formatNumber(territorialContext.comunasCount)} / ${formatNumber(territorialContext.corregimientosCount ?? 0)}`
                : t('stats.unavailable')}
            </span>
          </li>
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.barriosVeredas')}</span>
            <span className="stats-row-val">
              {territorialContext.barriosOfficialCount !== null
                ? `${formatNumber(territorialContext.barriosOfficialCount)} / ${formatNumber(territorialContext.veredasOfficialCount ?? 0)}`
                : t('stats.unavailable')}
            </span>
          </li>
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.specialUnits')}</span>
            <span className="stats-row-val">
              {territorialContext.specialUnitsCount !== null
                ? formatNumber(territorialContext.specialUnitsCount)
                : t('stats.unavailable')}
            </span>
          </li>
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.hydro')}</span>
            <span className="stats-row-val">
              {territorialContext.hydrographyCount !== null
                ? `${formatNumber(territorialContext.hydrographyCount)} · ${formatNumber(territorialContext.hydrographyLengthKm ?? 0)} km`
                : t('stats.unavailable')}
            </span>
          </li>
          <li className="stats-row">
            <span className="stats-row-name">{t('stats.context.localRoads')}</span>
            <span className="stats-row-val">
              {territorialContext.localRoadsCount !== null
                ? `${formatNumber(territorialContext.localRoadsCount)} · ${formatNumber(territorialContext.localRoadsLengthKm ?? 0)} km`
                : t('stats.unavailable')}
            </span>
          </li>
        </ul>

        {territorialContext.barriosCount !== null && (
          <p className="stats-note">
            {t('stats.context.subtypeNote', {
              sub1: formatNumber(territorialContext.barriosCount),
              sub2: formatNumber(territorialContext.veredasCount ?? 0),
              total: formatNumber(territorialContext.barriosVeredasTotalCount ?? 0),
            })}
          </p>
        )}

        <p className="stats-warn">{t('stats.context.warning')}</p>
        <dl className="stats-meta">
          <div>
            <dt>{t('stats.meta.source')}</dt>
            <dd>{t('stats.context.metaSource')}</dd>
          </div>
          <div>
            <dt>{t('stats.meta.date')}</dt>
            <dd>{t('stats.context.metaDate')}</dd>
          </div>
          <div>
            <dt>{t('stats.meta.method')}</dt>
            <dd>{t('stats.context.metaMethod')}</dd>
          </div>
        </dl>
      </div>

      {/* Bloque 4: Reportes comunitarios (separados) */}
      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.reports.title')}</h3>
        <div className="stats-row">
          <span className="stats-row-name">{t('stats.reports.count')}</span>
          <span className="stats-row-val">{formatNumber(communityReports.total)}</span>
        </div>
        <p className="stats-note">{t('stats.reports.note')}</p>
      </div>

      {/* Bloque 5: Metodología y preparación IA */}
      <div className="stats-card">
        <h3 className="stats-card-title">{t('stats.methodologyTitle')}</h3>
        <p className="stats-note">{t('stats.methodologyBody')}</p>
      </div>
    </section>
  )
}
