import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'

export type HelpTab = 'guide' | 'glossary'

interface HelpModalProps {
  open: boolean
  initialTab: HelpTab
  onClose: () => void
}

const GUIDE_STEP_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const
const GLOSSARY_TERM_NUMBERS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
] as const

export function HelpModal({ open, initialTab, onClose }: HelpModalProps) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<HelpTab>(initialTab)
  const titleId = useId()
  const backButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab)
    }
  }, [open, initialTab])

  useEffect(() => {
    if (!open) return
    backButtonRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="help-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="help-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="help-modal-header">
          <h2 id={titleId} className="help-modal-title">
            {t('help.modal.title')}
          </h2>
          <button
            ref={backButtonRef}
            type="button"
            className="btn-primary help-back-btn"
            onClick={onClose}
          >
            {t('help.modal.backToMap')}
          </button>
        </div>

        <div className="help-modal-tabs" role="tablist" aria-label={t('help.modal.tabsAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guide'}
            className={`help-tab ${activeTab === 'guide' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('guide')}
          >
            {t('help.btn.guide')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'glossary'}
            className={`help-tab ${activeTab === 'glossary' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('glossary')}
          >
            {t('help.btn.glossary')}
          </button>
        </div>

        <div className="help-modal-body">
          {activeTab === 'guide' ? (
            <div role="tabpanel" className="help-guide-panel">
              <p className="help-panel-intro">{t('help.guide.intro')}</p>
              <ol className="help-guide-list">
                {GUIDE_STEP_NUMBERS.map((num) => {
                  const titleKey = `help.guide.step${num}.title` as TranslationKey
                  const bodyKey = `help.guide.step${num}.body` as TranslationKey
                  return (
                    <li key={num} className="help-guide-item">
                      <h3 className="help-guide-step-title">{t(titleKey)}</h3>
                      <p className="help-guide-step-body">{t(bodyKey)}</p>
                    </li>
                  )
                })}
              </ol>
            </div>
          ) : (
            <div role="tabpanel" className="help-glossary-panel">
              <p className="help-panel-intro">{t('glossary.intro')}</p>
              <dl className="help-glossary-list">
                {GLOSSARY_TERM_NUMBERS.map((num) => {
                  const nameKey = `glossary.term${num}.name` as TranslationKey
                  const defKey = `glossary.term${num}.def` as TranslationKey
                  return (
                    <div key={num} className="help-glossary-item">
                      <dt className="help-glossary-term">{t(nameKey)}</dt>
                      <dd className="help-glossary-def">{t(defKey)}</dd>
                    </div>
                  )
                })}
              </dl>
            </div>
          )}
        </div>

        <div className="help-modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t('help.modal.backToMap')}
          </button>
        </div>
      </div>
    </div>
  )
}
