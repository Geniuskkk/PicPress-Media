import { i18n } from '@/i18n'

export interface PhotoSizePreset {
  id: string
  widthMm: number
  heightMm: number
  widthPx: number
  heightPx: number
  dpi: number
}

export const photoSizePresets: PhotoSizePreset[] = [
  { id: 'small-one-inch', widthMm: 22, heightMm: 32, widthPx: 260, heightPx: 378, dpi: 300 },
  { id: 'one-inch', widthMm: 25, heightMm: 35, widthPx: 295, heightPx: 413, dpi: 300 },
  { id: 'large-one-inch', widthMm: 33, heightMm: 48, widthPx: 389, heightPx: 566, dpi: 300 },
  { id: 'small-two-inch', widthMm: 35, heightMm: 45, widthPx: 413, heightPx: 531, dpi: 300 },
  { id: 'two-inch', widthMm: 35, heightMm: 49, widthPx: 413, heightPx: 579, dpi: 300 },
  { id: 'large-two-inch', widthMm: 35, heightMm: 53, widthPx: 413, heightPx: 626, dpi: 300 },
  { id: 'three-inch', widthMm: 55, heightMm: 84, widthPx: 649, heightPx: 991, dpi: 300 },
  { id: 'five-inch', widthMm: 89, heightMm: 127, widthPx: 1050, heightPx: 1499, dpi: 300 },
  { id: 'id-card', widthMm: 26, heightMm: 32, widthPx: 307, heightPx: 378, dpi: 300 },
  { id: 'driver-license', widthMm: 22, heightMm: 32, widthPx: 260, heightPx: 378, dpi: 300 },
  { id: 'teacher-cert', widthMm: 30, heightMm: 40, widthPx: 354, heightPx: 472, dpi: 300 },
  { id: 'graduate-photo', widthMm: 33, heightMm: 48, widthPx: 389, heightPx: 566, dpi: 300 },
  { id: 'cn-passport', widthMm: 33, heightMm: 48, widthPx: 389, heightPx: 566, dpi: 300 },
  { id: 'us-visa', widthMm: 51, heightMm: 51, widthPx: 602, heightPx: 602, dpi: 300 },
]

export function findPhotoSizePreset(id: string) {
  return photoSizePresets.find((preset) => preset.id === id)
}

export function getPhotoSizeRatio(preset: PhotoSizePreset) {
  return preset.widthPx / preset.heightPx
}

export function formatPhotoSizeLabel(preset: PhotoSizePreset) {
  return `${i18n.global.t(`photos.${preset.id}`)} (${preset.widthPx}x${preset.heightPx}px / ${preset.widthMm}x${preset.heightMm}mm)`
}