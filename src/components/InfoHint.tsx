import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'

interface InfoHintProps {
  topic: string
  body: string
}

export function InfoHint({ topic, body }: InfoHintProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <span ref={wrapRef} className="info-hint-wrap">
      <button
        type="button"
        className="info-hint-btn"
        aria-label={t('help.hint.aria', { topic })}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((prev) => !prev)
        }}
      >
        ?
      </button>
      {open && (
        <span id={popoverId} role="region" aria-label={topic} className="info-hint-popover">
          <strong className="info-hint-title">{topic}</strong>
          <span className="info-hint-body">{body}</span>
          <button
            type="button"
            className="info-hint-close"
            onClick={(e) => {
              e.stopPropagation()
              setOpen(false)
            }}
          >
            {t('help.hint.close')}
          </button>
        </span>
      )}
    </span>
  )
}
