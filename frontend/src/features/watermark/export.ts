import { processImage } from '@/features/image/imageApi'

export const formats = ['jpg', 'png', 'webp', 'avif'] as const
export type ExportFormat = typeof formats[number]

export function originalFormat(file: File | null): ExportFormat | undefined {
  if (!file) return
  const mime = file.type.toLowerCase()
  const kind = mime && mime !== 'application/octet-stream'
    ? mime.replace(/^image\//, '')
    : file.name.split('.').pop()?.toLowerCase()
  return kind === 'jpeg' ? 'jpg' : formats.find(f => f === kind)
}

export function canvasBlob(canvas: HTMLCanvasElement, format: Exclude<ExportFormat, 'avif'> = 'png') {
  const mime = format === 'jpg' ? 'image/jpeg' : `image/${format}`
  return new Promise<Blob>((resolve, reject) => {
    // Chromium selects lossless WebP at quality 1. Reject silent PNG fallbacks.
    canvas.toBlob(blob => {
      if (blob?.type === mime) resolve(blob)
      else reject(new Error(`Could not encode ${mime}`))
    }, mime, 1)
  })
}

export async function exportWatermark(canvas: HTMLCanvasElement, format: ExportFormat) {
  if (format === 'avif') {
    // Chromium cannot encode AVIF. Send the composited pixels to the local
    // encoder without any resize or target-size parameters.
    const png = await canvasBlob(canvas)
    const blob = await processImage({
      file: new File([png], 'watermark.png', { type: png.type }), format, quality: 100, stripMetadata: true,
    })
    if (blob.type !== 'image/avif') throw new Error('Expected AVIF output')
    return blob
  }
  if (format === 'jpg') {
    const ctx = canvas.getContext('2d')!
    ctx.save()
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
  }
  return canvasBlob(canvas, format)
}
