import { useI18n } from '../i18n/I18nContext'

interface Props {
  isOnline: boolean
  /** null = no se ha intentado cargar el mapa base */
  baseAvailable: boolean | null
}

type ConnState = 'online' | 'offline' | 'base-unavailable'

/**
 * Distingue tres situaciones que no son equivalentes:
 * tener red, no tener red, y tener red pero que el servidor de teselas falle.
 */
export default function ConnectionStatus({ isOnline, baseAvailable }: Props) {
  const { t } = useI18n()

  const state: ConnState = !isOnline
    ? 'offline'
    : baseAvailable === false
      ? 'base-unavailable'
      : 'online'

  const label =
    state === 'offline'
      ? t('conn.offline')
      : state === 'base-unavailable'
        ? t('conn.baseUnavailable')
        : t('conn.online')

  return (
    <span className={`conn conn-${state}`} role="status" aria-live="polite">
      <span className="conn-dot" aria-hidden="true" />
      {label}
    </span>
  )
}
