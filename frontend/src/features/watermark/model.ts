import { i18n } from '@/i18n'

export const presets = ['reference', 'confidential', 'review', 'private', 'copyright', 'document', 'custom'] as const
export type Preset = typeof presets[number]
export const layouts = ['center', 'diagonal', 'tile', 'corner'] as const
export type Layout = typeof layouts[number]
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
export type Layer = {
  kind: 'text' | 'image'
  visible: boolean
  text: string
  logo?: Blob
  logoInvalid?: boolean
  filename?: string
  wash: boolean
  font: string
  bold: boolean
  italic: boolean
  color: string
  stroke: boolean
  shadow: boolean
  opacity: number
  angle: number
  layout: Layout
  corner: Corner
  // Position is relative to the crop. Null means follow the layout's anchor.
  x: number | null
  y: number | null
  unit: 'auto' | '%' | 'px'
  size: number
  stagger: boolean
  gapX: number
  gapY: number
}
export interface Template { name: string; layers: Layer[] }
export type Size = { width: number; height: number }
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
export const snapshot = (layers: Layer[]) => layers.map(layer => ({ ...layer }))

export function datedText(text: string) {
  if (!text.includes('[date]')) return text
  const date = new Intl.DateTimeFormat(i18n.global.locale.value, { dateStyle: 'long' }).format(new Date())
  return text.replaceAll('[date]', date)
}

export function setLayout(layer: Layer, layout: Layout) {
  layer.layout = layout
  layer.x = layer.y = null
  layer.angle = layout === 'diagonal' || layout === 'tile' ? -30 : 0
}

export function makeLayer(preset: Preset = 'reference'): Layer {
  const layer: Layer = {
    kind: 'text', visible: true, text: i18n.global.t('wm.copy.' + preset),
    font: '', bold: false, italic: false, color: '#808080', stroke: false, shadow: false,
    opacity: 25, angle: -30, layout: 'diagonal', corner: 'br', x: null, y: null,
    unit: 'auto', size: 8, stagger: true, gapX: 10, gapY: 10, wash: false,
  }
  if (preset === 'review' || preset === 'private' || preset === 'document') setLayout(layer, 'tile')
  if (preset === 'confidential') layer.color = '#cf3030'
  if (preset === 'copyright') {
    setLayout(layer, 'corner')
    layer.color = '#ffffff'
    layer.opacity = 80
    layer.shadow = true
  }
  return layer
}

// Immutable image blobs can be shared by undo snapshots without copying pixel buffers.
const decoded = new WeakMap<Blob, Promise<HTMLImageElement>>()
export function loadLogo(file: Blob) {
  let pending = decoded.get(file)
  if (!pending) {
    pending = (async () => {
      const url = URL.createObjectURL(file)
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        const sample = document.createElement('canvas')
        sample.width = sample.height = 128
        const ctx = sample.getContext('2d')!
        ctx.drawImage(img, 0, 0, 128, 128)
        if (!ctx.getImageData(0, 0, 128, 128).data.some((a, i) => i % 4 === 3 && a > 0)) throw new Error('transparent')
        return img
      } finally { URL.revokeObjectURL(url) }
    })()
    decoded.set(file, pending)
  }
  return pending
}

export const defaultFonts = ['Arial', 'Helvetica Neue', 'PingFang SC', 'Songti SC', 'Heiti SC', 'Microsoft YaHei', 'SimSun', 'SimHei', 'Noto Sans CJK SC', 'Georgia', 'Times New Roman', 'Courier New']
const fontCache = new Map<string, boolean>()
export function hasFont(name: string) {
  if (!name) return true
  if (!fontCache.has(name)) {
    const ctx = document.createElement('canvas').getContext('2d')!
    const width = (font: string) => {
      ctx.font = '64px ' + font
      return ctx.measureText('WWii印章水印0123').width
    }
    fontCache.set(name, ['monospace', 'serif'].some(base => width(JSON.stringify(name) + ',' + base) !== width(base)))
  }
  return fontCache.get(name)!
}

export function issue(layers: Layer[]) {
  if (!layers.some(l => l.visible)) return 'wm.noVisible'
  for (const layer of layers) {
    if (!layer.visible) continue
    if (layer.kind === 'text' && !layer.text.trim()) return 'wm.noText'
    if (layer.kind === 'image' && !layer.logo) return layer.logoInvalid ? 'wm.badLogo' : 'wm.noLogo'
    if (layer.unit !== 'auto' && !(layer.size > 0)) return 'wm.badSize'
  }
  return ''
}
