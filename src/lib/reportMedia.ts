/** Preparación local de una fotografía opcional de un reporte. */

export const ALLOWED_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_INPUT_PHOTO_BYTES = 10 * 1024 * 1024
export const MAX_STORED_PHOTO_BYTES = 300 * 1024
export const MAX_PHOTO_DIMENSION = 1600

export interface ReportMediaDraft {
  blob: Blob
  mimeType: 'image/jpeg'
  size: number
  width: number
  height: number
  capturedAt: string
}

export function validatePhotoFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!ALLOWED_PHOTO_MIME_TYPES.includes(file.type as (typeof ALLOWED_PHOTO_MIME_TYPES)[number])) {
    return 'Elige una imagen JPEG, PNG o WebP.'
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_INPUT_PHOTO_BYTES) {
    return `La imagen no puede superar ${Math.round(MAX_INPUT_PHOTO_BYTES / 1024 / 1024)} MB.`
  }
  return null
}

function imageFromFile(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof globalThis.createImageBitmap === 'function') {
    return globalThis.createImageBitmap(file).then((bitmap) => ({
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    }))
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('La imagen no pudo abrirse.'))
    }
    image.src = url
  })
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('El navegador no pudo procesar la imagen.'))
        return
      }
      resolve(blob)
    }, 'image/jpeg', quality)
  })
}

/** Re-encode mediante canvas para retirar EXIF y controlar tamaño/dimensiones. */
export async function prepareReportMedia(file: File): Promise<ReportMediaDraft> {
  const validationError = validatePhotoFile(file)
  if (validationError) throw new Error(validationError)

  const image = await imageFromFile(file)
  try {
    if (!image.width || !image.height) throw new Error('La imagen no tiene dimensiones válidas.')
    const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(image.width, image.height))
    const width = Math.max(1, Math.round(image.width * scale))
    const height = Math.max(1, Math.round(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('El navegador no pudo preparar la imagen.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image.source, 0, 0, width, height)

    let blob = await canvasBlob(canvas, 0.82)
    for (const quality of [0.68, 0.54, 0.42]) {
      if (blob.size <= MAX_STORED_PHOTO_BYTES) break
      blob = await canvasBlob(canvas, quality)
    }
    if (blob.size > MAX_STORED_PHOTO_BYTES) {
      throw new Error(`La imagen comprimida supera ${Math.round(MAX_STORED_PHOTO_BYTES / 1024)} KB.`)
    }

    return {
      blob,
      mimeType: 'image/jpeg',
      size: blob.size,
      width,
      height,
      capturedAt: new Date().toISOString(),
    }
  } finally {
    image.close?.()
  }
}
