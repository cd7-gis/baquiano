import { useCallback, useState } from 'react'
import type { TranslationKey } from '../i18n/es'
import { useI18n } from '../i18n/I18nContext'
import { login, type LoginCredentials } from '../lib/auth'
import { resolveApiBase } from './../lib/communitySync'

export interface LoginFormProps {
  onLogin: () => void
  onClose: () => void
}

export default function LoginForm({ onLogin, onClose }: LoginFormProps) {
  const { t } = useI18n()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const base = resolveApiBase()

  const handleSubmit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault()
      setErrorKey(null)
      setErrorMessage(null)
      if (!base) return

      setLoggingIn(true)
      try {
        const credentials: LoginCredentials = { username, password }
        const result = await login(credentials, base)
        if (result.ok) {
          onLogin()
        } else {
          setErrorKey('auth.error.invalidCredentials')
          setErrorMessage(result.error ?? null)
        }
      } finally {
        setLoggingIn(false)
      }
    },
    [base, username, password, onLogin],
  )

  return (
    <div className="login-shell" role="dialog" aria-modal="true" aria-labelledby="login-title">
      <button
        type="button"
        className="login-close"
        aria-label={t('auth.btnClose') || 'Cerrar'}
        onClick={onClose}
      >
        ✕
      </button>
      <div className="login-card">
        <div className="login-header">
          <h2 id="login-title">{t('auth.title')}</h2>
          <p>{t('auth.subtitle')}</p>
        </div>

        {!base ? (
          <p className="login-note">{t('auth.syncNotConfigured')}</p>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <label className="login-field" htmlFor="login-username">
              <span>{t('auth.labelUsername')}</span>
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>

            <label className="login-field" htmlFor="login-password">
              <span>{t('auth.labelPassword')}</span>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {errorKey && (
              <p className="login-error" role="alert" aria-live="polite">
                {errorMessage ? errorMessage : t(errorKey)}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loggingIn}
            >
              {loggingIn ? t('auth.loggingIn') : t('auth.btnLogin')}
            </button>
          </form>
        )}

        <p className="login-note">{t('auth.deviceOnlyNote')}</p>
        <button
          type="button"
          className="btn btn-secondary login-cancel"
          onClick={onClose}
        >
          {t('action.cancel')}
        </button>
      </div>
    </div>
  )
}
