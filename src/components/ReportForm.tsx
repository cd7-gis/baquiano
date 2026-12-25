import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  MAX_DESCRIPTION_LENGTH,
  ANIMAL_CONTEXTS,
  MAX_ANIMAL_KIND_LENGTH,
  REPORT_TYPES,
  isValidReportType,
  type ReportType,
  type AnimalContext,
} from '../domain/communityReport'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/es'
import { prepareReportMedia, type ReportMediaDraft } from '../lib/reportMedia'

const REPORT_TYPE_KEYS: Record<ReportType, TranslationKey> = {
  LANDSLIDE: 'reportType.LANDSLIDE',
  FALLEN_TREE: 'reportType.FALLEN_TREE',
  FLOODING: 'reportType.FLOODING',
  DAMAGED_BRIDGE: 'reportType.DAMAGED_BRIDGE',
  BLOCKED_PATH: 'reportType.BLOCKED_PATH',
  ROAD_DAMAGE: 'reportType.ROAD_DAMAGE',
  ANIMAL_ON_PATH: 'reportType.ANIMAL_ON_PATH',
  OTHER: 'reportType.OTHER',
}

const ANIMAL_CONTEXT_KEYS: Record<AnimalContext, TranslationKey> = {
  LOOSE_ANIMAL: 'animalContext.LOOSE_ANIMAL',
  RISK_BEHAVIOR: 'animalContext.RISK_BEHAVIOR',
  TEMPORARY_CROSSING: 'animalContext.TEMPORARY_CROSSING',
  OTHER: 'animalContext.OTHER',
}

const REPORT_ICON_PATHS: Record<ReportType, string> = {
  LANDSLIDE: '<path d="m4 19 7-9 4 4 5-7"/><path d="M4 20h17"/>',
  FALLEN_TREE: '<path d="m5 19 14-14"/><path d="m7 17 3 3M10 14l3 3M13 11l3 3"/>',
  FLOODING: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/>',
  DAMAGED_BRIDGE: '<path d="M3 9h18M5 9v8m14-8v8M4 17h16"/><path d="M8 9c0 5 8 5 8 0"/>',
  BLOCKED_PATH: '<path d="M5 4v16M19 4v16M3 7h18M3 17h18"/><path d="m7 7 10 10m0-10L7 17"/>',
  ROAD_DAMAGE: '<path d="M8 3 6 21M16 3l2 18M10 8l4 4-4 4"/>',
  ANIMAL_ON_PATH: '<path d="M7 10c-2-2-4 1-2 3m12-3c2-2 4 1 2 3M9 16c1 2 5 2 6 0l-1-4H10l-1 4Z"/><circle cx="10" cy="8" r="1"/><circle cx="14" cy="8" r="1"/>',
  OTHER: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5m0 3h.01"/>',
}

export interface SelectedLocation {
  latitude: number
  longitude: number
}

interface Props {
  draftId: string
  location: SelectedLocation
  saving: boolean
  saveError: string | null
  onSave: (payload: {
    type: ReportType
    description: string
    animalContext?: AnimalContext
    animalKind?: string
    photo?: ReportMediaDraft
  }) => Promise<void>
  onCancel: () => void
}

export default function ReportForm({
  draftId,
  location,
  saving,
  saveError,
  onSave,
  onCancel,
}: Props) {
  const { t, formatNumber } = useI18n()
  const [type, setType] = useState<string>('')
  const [animalContext, setAnimalContext] = useState<AnimalContext | ''>('')
  const [animalKind, setAnimalKind] = useState('')
  const [photo, setPhoto] = useState<ReportMediaDraft | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [description, setDescription] = useState('')
  const [validationErrorKey, setValidationErrorKey] = useState<TranslationKey | null>(
    null,
  )
  const submitLockRef = useRef(false)
  const categoryRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    categoryRef.current?.focus()
  }, [draftId])

  useEffect(() => {
    if (!saving) {
      submitLockRef.current = false
    }
  }, [saving])

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    }
  }, [photoPreviewUrl])

  const charCount = description.length
  const overLimit = charCount > MAX_DESCRIPTION_LENGTH

  const handleSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault()
    if (saving || submitLockRef.current) return

    if (!isValidReportType(type)) {
      setValidationErrorKey('form.validationCategory')
      categoryRef.current?.focus()
      return
    }

    if (type === 'ANIMAL_ON_PATH' && !ANIMAL_CONTEXTS.includes(animalContext as AnimalContext)) {
      setValidationErrorKey('form.validationAnimalContext')
      return
    }

    if (description.length > MAX_DESCRIPTION_LENGTH) {
      setValidationErrorKey('form.validationMaxLength')
      return
    }

    setValidationErrorKey(null)
    submitLockRef.current = true
    try {
      await onSave({
        type,
        description,
        ...(type === 'ANIMAL_ON_PATH'
          ? { animalContext: animalContext as AnimalContext, animalKind }
          : {}),
        ...(photo ? { photo } : {}),
      })
    } finally {
      submitLockRef.current = false
    }
  }

  return (
    <section
      className="report-form-card"
      role="dialog"
      aria-modal="false"
      aria-labelledby="report-form-title"
      aria-describedby="report-form-notice"
    >
      <div className="report-form-header">
        <div>
          <h2 id="report-form-title">{t('form.title')}</h2>
          <p className="report-form-draft-id">{t('form.unsavedDraft')}</p>
        </div>
        <button
          type="button"
          className="report-form-close"
          onClick={onCancel}
          disabled={saving}
          aria-label={t('form.cancelAria')}
        >
          ✕
        </button>
      </div>

      <p id="report-form-notice" className="report-form-notice" role="status">
        <strong>{t('form.noticeStrong')}</strong> {t('form.noticeBody')}
      </p>

      <div className="report-form-coords" aria-label={t('form.locationAria')}>
        <span className="report-form-coords-label">{t('form.locationLabel')}</span>
        <span className="report-form-coords-value">
          {formatNumber(location.latitude, {
            minimumFractionDigits: 4,
            maximumFractionDigits: 4,
          })}
          ,{' '}
          {formatNumber(location.longitude, {
            minimumFractionDigits: 4,
            maximumFractionDigits: 4,
          })}
        </span>
      </div>

      <form onSubmit={handleSubmit} noValidate className="report-form">
        <fieldset className="report-category-fieldset" aria-describedby={validationErrorKey ? 'report-form-validation' : undefined}>
          <legend>
            {t('form.categoryLabel')} <span className="form-required" aria-hidden="true">*</span>
          </legend>
          <div className="report-category-grid">
            {REPORT_TYPES.map((value, index) => (
              <label key={value} className={`report-category-option${type === value ? ' is-selected' : ''}`}>
                <input
                  ref={index === 0 ? categoryRef : undefined}
                  type="radio"
                  name="category"
                  value={value}
                  checked={type === value}
                  onChange={() => {
                    setType(value)
                    if (value !== 'ANIMAL_ON_PATH') {
                      setAnimalContext('')
                      setAnimalKind('')
                    }
                    if (validationErrorKey) setValidationErrorKey(null)
                  }}
                  disabled={saving}
                />
                <svg className="report-category-icon" viewBox="0 0 24 24" aria-hidden="true">{<g dangerouslySetInnerHTML={{ __html: REPORT_ICON_PATHS[value] }} />}</svg>
                <span>{t(REPORT_TYPE_KEYS[value])}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {type === 'ANIMAL_ON_PATH' && (
          <div className="animal-fields">
            <div className="form-field">
              <label htmlFor="animal-context">{t('form.animalContextLabel')} *</label>
              <select
                id="animal-context"
                value={animalContext}
                onChange={(ev) => {
                  setAnimalContext(ev.target.value as AnimalContext | '')
                  if (validationErrorKey) setValidationErrorKey(null)
                }}
                disabled={saving}
                required
              >
                <option value="">{t('form.animalContextPlaceholder')}</option>
                {ANIMAL_CONTEXTS.map((value) => (
                  <option key={value} value={value}>{t(ANIMAL_CONTEXT_KEYS[value])}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="animal-kind">{t('form.animalKindLabel')}</label>
              <input
                id="animal-kind"
                value={animalKind}
                maxLength={MAX_ANIMAL_KIND_LENGTH}
                onChange={(ev) => setAnimalKind(ev.target.value)}
                disabled={saving}
                placeholder={t('form.animalKindPlaceholder')}
              />
            </div>
          </div>
        )}

        <div className="form-field">
          <div className="form-label-row">
            <label htmlFor="report-description">{t('form.descriptionLabel')}</label>
            <span
              className={overLimit ? 'char-count is-over' : 'char-count'}
              aria-live="polite"
            >
              {charCount}/{MAX_DESCRIPTION_LENGTH}
            </span>
          </div>
          <textarea
            id="report-description"
            name="description"
            rows={2}
            value={description}
            onChange={(ev) => {
              setDescription(ev.target.value)
              if (validationErrorKey) setValidationErrorKey(null)
            }}
            disabled={saving}
            placeholder={t('form.descriptionPlaceholder')}
            aria-invalid={overLimit}
            aria-describedby="report-description-hint"
          />
          <p id="report-description-hint" className="form-hint">
            {t('form.descriptionHint', { max: MAX_DESCRIPTION_LENGTH })}
          </p>
        </div>

        <div className="form-field report-photo-field">
          <label htmlFor="report-photo">{t('form.photoLabel')}</label>
          <input
            id="report-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            disabled={saving || photoProcessing}
            onChange={(ev) => {
              const file = ev.target.files?.[0]
              if (!file) return
              setPhotoError(null)
              setPhotoProcessing(true)
              void prepareReportMedia(file)
                .then((prepared) => {
                  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
                  setPhoto(prepared)
                  setPhotoPreviewUrl(URL.createObjectURL(prepared.blob))
                })
                .catch((err) => {
                  setPhoto(null)
                  setPhotoError(err instanceof Error ? err.message : t('form.photoError'))
                })
                .finally(() => setPhotoProcessing(false))
              ev.currentTarget.value = ''
            }}
            aria-describedby="report-photo-hint"
          />
          <p id="report-photo-hint" className="form-hint">{t('form.photoHint')}</p>
          {photoProcessing && <p className="form-hint" role="status">{t('form.photoProcessing')}</p>}
          {photoError && <div className="form-error" role="alert">{photoError}</div>}
          {photoPreviewUrl && (
            <div className="report-photo-preview">
              <img src={photoPreviewUrl} alt={t('form.photoPreviewAlt')} />
              <button
                type="button"
                className="btn btn-ghost-danger btn-sm"
                onClick={() => {
                  URL.revokeObjectURL(photoPreviewUrl)
                  setPhotoPreviewUrl(null)
                  setPhoto(null)
                }}
                disabled={saving || photoProcessing}
              >
                {t('form.photoRemove')}
              </button>
            </div>
          )}
        </div>

        <div className="report-form-disclaimer">
          <span>{t('form.disclaimerDevice')}</span>
          <span>{t('form.disclaimerUnverified')}</span>
        </div>

        {validationErrorKey && (
          <div id="report-form-validation" className="form-error" role="alert">
            {t(validationErrorKey, { max: MAX_DESCRIPTION_LENGTH })}
          </div>
        )}

        {saveError && (
          <div className="form-error" role="alert">
            <strong>{t('form.saveErrorTitle')}</strong>
            <div className="form-error-detail">{saveError}</div>
          </div>
        )}

        <div className="report-form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={saving}
          >
            {t('action.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || overLimit}
          >
            {saving ? t('action.saving') : t('action.saveReport')}
          </button>
        </div>
      </form>
    </section>
  )
}
