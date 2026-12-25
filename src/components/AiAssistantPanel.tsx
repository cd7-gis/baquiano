/**
 * Territorial AI assistant panel (F8).
 * - Explicit per-query consent for community context (opt-in, never persisted).
 * - No photos/coordinates/IDs/descriptions sent.
 * - Offline: blocks send, keeps draft and session history.
 * - No simulated AI responses.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { CommunityReport } from '../domain/communityReport'
import type { TerritorialStatsSummary } from '../lib/networkStats'
import {
  askTerritorialAssistant,
  buildCommunityContextPayload,
  fetchAiStatus,
  type AiAskResult,
  type AiStatus,
} from '../lib/aiAssistant'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  result?: AiAskResult
  timestamp: string
}

interface Props {
  open: boolean
  onClose: () => void
  stats: TerritorialStatsSummary
  reports: readonly CommunityReport[]
  isOnline: boolean
  apiConfigured: boolean
}

function nowIso() {
  return new Date().toISOString()
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function AiAssistantPanel({
  open,
  onClose,
  stats,
  reports,
  isOnline,
  apiConfigured,
}: Props) {
  const { t, locale, formatDate } = useI18n()
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState<AiStatus>('unknown')
  const [statusChecked, setStatusChecked] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [communityConsent, setCommunityConsent] = useState(false)
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const canCheckStatus = apiConfigured && isOnline

  useEffect(() => {
    if (!open || !canCheckStatus || statusChecked) return
    let cancelled = false
    void (async () => {
      const s = await fetchAiStatus()
      if (!cancelled) {
        setStatus(s)
        setStatusChecked(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, canCheckStatus, statusChecked])

  useEffect(() => {
    if (!isOnline) {
      setStatus('unavailable')
      setStatusChecked(false)
    }
  }, [isOnline])

  useEffect(() => {
    listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, pending])


  const communityPreview = useMemo(() => {
    return buildCommunityContextPayload(reports, selectedReportIds, communityConsent)
  }, [reports, selectedReportIds, communityConsent])

  const canSend =
    !pending &&
    isOnline &&
    apiConfigured &&
    question.trim().length >= 3 &&
    question.trim().length <= 1000

  const onToggleReport = (id: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 5 ? prev : [...prev, id],
    )
  }

  const onNewConversation = () => {
    if (pending) return
    setMessages([])
    setErrorKey(null)
    setQuestion('')
    setCommunityConsent(false)
    setSelectedReportIds([])
  }

  const onSend = async () => {
    const trimmed = question.trim()
    if (!trimmed || pending) return
    if (!isOnline || !apiConfigured) {
      setErrorKey('ai.error.offline')
      return
    }

    const userMsg: ChatMessage = { id: makeId(), role: 'user', text: trimmed, timestamp: nowIso() }
    setMessages((prev) => [...prev, userMsg])
    setQuestion('')
    setErrorKey(null)
    setPending(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const result = await askTerritorialAssistant({
        question: trimmed,
        locale,
        stats,
        reports,
        selectedReportIds,
        communityAuthorized: communityConsent,
        signal: controller.signal,
      })

      if (result.status === 'ok') {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            text: result.answer,
            result,
            timestamp: result.generated_at ?? nowIso(),
          },
        ])
      } else if (result.status === 'unavailable') {
        setErrorKey('ai.error.unavailable')
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            text: t('ai.error.unavailable'),
            result,
            timestamp: nowIso(),
          },
        ])
      } else {
        setErrorKey('ai.error.failed')
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            text: t('ai.error.failed'),
            result,
            timestamp: nowIso(),
          },
        ])
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return
      setErrorKey('ai.error.failed')
      setMessages((prev) => [
        ...prev,
        { id: makeId(), role: 'assistant', text: t('ai.error.failed'), timestamp: nowIso() },
      ])
    } finally {
      setPending(false)
      abortRef.current = null
      // Per-query consent: reset after a send attempt to avoid silent reuse.
      setCommunityConsent(false)
      setSelectedReportIds([])
    }
  }

  if (!open) return null

  const statusLabel = !apiConfigured
    ? t('ai.status.notConfigured')
    : !isOnline
      ? t('ai.status.offline')
      : status === 'available'
        ? t('ai.status.available')
        : status === 'unknown'
          ? t('ai.status.checking')
          : t('ai.status.unavailable')

  return (
    <aside id="ai-assistant-panel" className="ai-panel" aria-label={t('ai.title')} aria-live="polite">
      <div className="ai-panel-header">
        <div>
          <h2 className="ai-panel-title">{t('ai.title')}</h2>
          <p className="ai-panel-subtitle">{t('ai.subtitle')}</p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={onClose} aria-label={t('ai.close')}>
          {t('ai.close')}
        </button>
      </div>

      <div className={`ai-status ai-status-${!apiConfigured ? 'off' : !isOnline ? 'offline' : status}`}>
        <span className="ai-status-dot" aria-hidden="true" />
        <span>{statusLabel}</span>
      </div>

      <p className="ai-scope-note">{t('ai.scopeNote')}</p>

      <div className="ai-messages" ref={listRef} role="log" aria-label={t('ai.messagesLabel')} aria-relevant="additions">
        {messages.length === 0 && <p className="ai-empty">{t('ai.empty')}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`ai-msg ai-msg-${m.role}`}>
            <div className="ai-msg-meta">
              <strong>{m.role === 'user' ? t('ai.you') : t('ai.assistant')}</strong>
              <span className="ai-msg-time">{formatDate(m.timestamp)}</span>
            </div>
            <p className="ai-msg-text">{m.text}</p>
            {m.role === 'assistant' && m.result?.status === 'ok' && (
              <div className="ai-result-meta">
                {m.result.insufficient_evidence && (
                  <p className="ai-insufficient">{t('ai.insufficientEvidence')}</p>
                )}
                {m.result.data_timestamp && (
                  <p className="ai-meta-line">
                    <span className="ai-meta-label">{t('ai.dataTimestamp')}:</span> {m.result.data_timestamp}
                  </p>
                )}
                {m.result.sources.length > 0 && (
                  <details className="ai-details">
                    <summary>{t('ai.sources')} ({m.result.sources.length})</summary>
                    <ul className="ai-source-list">
                      {m.result.sources.map((s) => (
                        <li key={s.reference_id} className="ai-source-item">
                          <strong>{s.source_name}</strong> — {s.product}
                          {s.source_date ? ` (${s.source_date})` : ''}
                          {s.url ? (
                            <>
                              {' '}
                              <a href={s.url} target="_blank" rel="noreferrer noopener">{t('ai.sourceLink')}</a>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {m.result.limitations.length > 0 && (
                  <details className="ai-details">
                    <summary>{t('ai.limitations')}</summary>
                    <ul className="ai-limit-list">
                      {m.result.limitations.map((l, i) => (
                        <li key={`${i}-${l.slice(0, 24)}`}>{l}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>
        ))}
        {pending && <p className="ai-pending" role="status">{t('ai.pending')}</p>}
      </div>

      <div className="ai-compose">
        <label className="ai-label" htmlFor="ai-question">{t('ai.questionLabel')}</label>
        <textarea
          id="ai-question"
          className="ai-input"
          rows={3}
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t('ai.placeholder')}
          disabled={pending}
        />
        <div className="ai-compose-meta">
          <span className="ai-charcount">{question.trim().length}/1000</span>
          {!isOnline && <span className="ai-inline-warn">{t('ai.offlineBlocked')}</span>}
          {isOnline && !apiConfigured && <span className="ai-inline-warn">{t('ai.notConfiguredInline')}</span>}
        </div>

        <details className="ai-consent-box">
          <summary>{t('ai.communityContextTitle')}</summary>
          <p className="ai-consent-note">{t('ai.communityContextNote')}</p>
          <label className="ai-consent-check">
            <input
              type="checkbox"
              checked={communityConsent}
              onChange={(e) => {
                setCommunityConsent(e.target.checked)
                if (!e.target.checked) setSelectedReportIds([])
              }}
              disabled={pending}
            />
            <span>{t('ai.communityConsentLabel')}</span>
          </label>

          {communityConsent && (
            <div className="ai-report-picker">
              <p className="ai-consent-note">{t('ai.communitySelectHint')}</p>
              {reports.length === 0 ? (
                <p className="ai-consent-note">{t('ai.noReports')}</p>
              ) : (
                <ul className="ai-report-pick-list">
                  {reports.slice(0, 20).map((r) => (
                    <li key={r.id}>
                      <label className="ai-report-pick-item">
                        <input
                          type="checkbox"
                          checked={selectedReportIds.includes(r.id)}
                          onChange={() => onToggleReport(r.id)}
                          disabled={pending || (!selectedReportIds.includes(r.id) && selectedReportIds.length >= 5)}
                        />
                        <span>{r.type} · {r.createdAt.slice(0, 10)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {communityPreview && (
                <div className="ai-preview">
                  <p className="ai-preview-title">{t('ai.willSendTitle')}</p>
                  <ul className="ai-preview-list">
                    {communityPreview.items.map((item, i) => (
                      <li key={`${item.reportType}-${item.createdDate}-${i}`}>
                        {item.reportType} · {item.createdDate}{item.animalContext ? ` · ${item.animalContext}` : ''}
                      </li>
                    ))}
                  </ul>
                  <p className="ai-preview-note">{t('ai.willNotSend')}</p>
                </div>
              )}
            </div>
          )}
        </details>

        {errorKey && <p className="form-error" role="alert">{t(errorKey as never)}</p>}

        <div className="ai-actions">
          <button type="button" className="btn-secondary" onClick={onNewConversation} disabled={pending}>
            {t('ai.newConversation')}
          </button>
          <button type="button" className="btn-primary" onClick={() => void onSend()} disabled={!canSend}>
            {pending ? t('ai.sending') : t('ai.send')}
          </button>
        </div>
        <p className="ai-footer-note">{t('ai.footerNote')}</p>
      </div>
    </aside>
  )
}
