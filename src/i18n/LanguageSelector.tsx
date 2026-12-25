import { useI18n } from './I18nContext'

export default function LanguageSelector() {
  const { locale, setLocale, t } = useI18n()

  return (
    <div className="lang-switch" role="group" aria-label={t('header.ariaLanguage')}>
      <button
        type="button"
        className={locale === 'es' ? 'lang-btn is-active' : 'lang-btn'}
        onClick={() => setLocale('es')}
        aria-pressed={locale === 'es'}
        aria-label={t('lang.esFull')}
      >
        {t('lang.es')}
      </button>
      <button
        type="button"
        className={locale === 'en' ? 'lang-btn is-active' : 'lang-btn'}
        onClick={() => setLocale('en')}
        aria-pressed={locale === 'en'}
        aria-label={t('lang.enFull')}
      >
        {t('lang.en')}
      </button>
    </div>
  )
}
