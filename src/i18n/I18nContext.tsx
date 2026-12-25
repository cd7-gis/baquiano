import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { es, type Dictionary, type TranslationKey } from './es'
import { en } from './en'

export type Locale = 'es' | 'en'

export const LOCALE_STORAGE_KEY = 'baquiano:locale'
export const DEFAULT_LOCALE: Locale = 'es'

const DICTIONARIES: Record<Locale, Dictionary> = { es, en }
const INTL_LOCALES: Record<Locale, string> = { es: 'es-CO', en: 'en-US' }

const ISO_UTC_CHECK =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/

export type TranslationParams = Record<string, string | number>

export interface I18nContextValue {
  locale: Locale
  setLocale: (next: Locale) => void
  t: (key: TranslationKey, params?: TranslationParams) => string
  formatDate: (isoUtc: string) => string
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
}

export function normalizeLocale(raw: unknown): Locale {
  return raw === 'en' ? 'en' : 'es'
}

function readStoredLocale(): Locale {
  if (typeof localStorage === 'undefined') return DEFAULT_LOCALE
  try {
    return normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY))
  } catch {
    // Si localStorage está bloqueado, se usa el idioma predeterminado.
    return DEFAULT_LOCALE
  }
}

function writeStoredLocale(locale: Locale): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // No bloqueante si el navegador restringe localStorage.
  }
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key]
    return value === undefined ? match : String(value)
  })
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale)

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(normalizeLocale(next))
  }, [])

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      const dict = DICTIONARIES[locale] ?? es
      const template = dict[key] ?? es[key]
      return interpolate(template, params)
    },
    [locale],
  )

  const formatDate = useCallback(
    (isoUtc: string) => {
      if (!ISO_UTC_CHECK.test(isoUtc)) {
        return t('list.invalidDate')
      }
      const parsed = new Date(isoUtc)
      if (Number.isNaN(parsed.getTime())) {
        return t('list.invalidDate')
      }
      try {
        return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(parsed)
      } catch {
        return isoUtc
      }
    },
    [locale, t],
  )

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => {
      try {
        return new Intl.NumberFormat(INTL_LOCALES[locale], options).format(value)
      } catch {
        return String(value)
      }
    },
    [locale],
  )

  useEffect(() => {
    writeStoredLocale(locale)
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale
      document.title = DICTIONARIES[locale]['meta.title']
      const descMeta = document.querySelector('meta[name="description"]')
      if (descMeta) {
        descMeta.setAttribute('content', DICTIONARIES[locale]['meta.description'])
      }
    }
  }, [locale])

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t, formatDate, formatNumber }),
    [locale, setLocale, t, formatDate, formatNumber],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider')
  }
  return ctx
}
