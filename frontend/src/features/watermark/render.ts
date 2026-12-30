import { clamp, datedText, hasFont, loadLogo, type Layer, type Size } from './model'

export type Geometry = Size & { x: number; y: number; angle: number; size: number; extentX: number; extentY: number }
export type Hit = Geometry & { index: number }

function fontStyle(l: Layer, px: number) {
  const family = l.font && hasFont(l.font) ? JSON.stringify(l.font) + ', ' : ''
  return [l.italic ? 'italic' : '', l.bold ? 'bold' : '', px + 'px', family + 'system-ui, sans-serif'].join(' ').trim()
}

// Layout is always in output pixels. Only the final canvas transform varies with zoom or DPR.
export function geometry(ctx: CanvasRenderingContext2D, l: Layer, frame: Size, image?: HTMLImageElement) {
  const { width: w, height: h } = frame
  const side = Math.min(w, h)
  const lines = (image ? '' : datedText(l.text)).split('\n')
  const tile = l.layout === 'tile'
  const corner = l.layout === 'corner'
  const angle = l.angle * Math.PI / 180
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle))
  ctx.font = fontStyle(l, 100)
  const unitW = image ? 1 : Math.max(.1, ...lines.map(line => ctx.measureText(line).width / 100))
  const unitH = image ? image.naturalHeight / image.naturalWidth : lines.length * 1.25
  const base = image ? w : side
  const maxFit = Math.min(w / (unitW * cos + unitH * sin), h / (unitW * sin + unitH * cos))
  const auto = Math.min(side * (tile ? .055 : corner ? .05 : .14), maxFit * (tile ? .38 : corner ? .35 : .82))
  const size = l.unit === 'auto' ? auto : l.unit === '%' ? base * l.size / 100 : l.size
  const width = unitW * size, height = unitH * size
  const extentX = (width * cos + height * sin) / 2, extentY = (height * cos + width * sin) / 2
  const margin = side * .04
  const anchorX = corner ? Math.min(w / 2, extentX + margin) : w / 2
  const anchorY = corner ? Math.min(h / 2, extentY + margin) : h / 2
  const x = l.x === null ? (l.corner.endsWith('r') ? w - anchorX : anchorX) : l.x * w
  const y = l.y === null ? (l.corner.startsWith('b') ? h - anchorY : anchorY) : l.y * h
  return { x, y, width, height, angle, size, extentX, extentY, lines }
}

function paintLayer(ctx: CanvasRenderingContext2D, layer: Layer, index: number, frame: Size, hits: Hit[], image?: HTMLImageElement) {
  const g = geometry(ctx, layer, frame, image)
  const { width, height, size, extentX, extentY } = g
  if (!(size > 0) || !Number.isFinite(width + height)) throw new Error('Invalid watermark geometry')
  ctx.save()
  ctx.globalAlpha = clamp(layer.opacity, 1, 100) / 100
  if (image) {
    if (layer.wash) ctx.filter = 'saturate(35%) brightness(145%)'
  } else {
    ctx.font = fontStyle(layer, size)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = layer.color
    ctx.lineWidth = size * .06
    ctx.lineJoin = 'round'
    ctx.strokeStyle = layer.color === '#ffffff' ? '#151515' : '#ffffff'
    if (layer.shadow) {
      const scale = ctx.getTransform().d
      ctx.shadowColor = 'rgba(0,0,0,.65)'
      ctx.shadowBlur = size * .12 * scale
      ctx.shadowOffsetY = size * .06 * scale
    }
  }
  function stamp(x: number, y: number) {
    hits.push({ index, x, y, width, height, angle: g.angle, size, extentX, extentY })
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(g.angle)
    if (image) ctx.drawImage(image, -width / 2, -height / 2, width, height)
    else g.lines.forEach((line, i) => {
      const baseline = (i - (g.lines.length - 1) / 2) * size * 1.25
      if (layer.stroke) ctx.strokeText(line, 0, baseline)
      ctx.fillText(line, 0, baseline)
    })
    ctx.restore()
  }
  if (layer.layout !== 'tile') stamp(g.x, g.y)
  else {
    const side = Math.min(frame.width, frame.height)
    const dx = 2 * extentX + side * Math.max(0, layer.gapX) / 100
    const dy = 2 * extentY + side * Math.max(0, layer.gapY) / 100
    if ((frame.width / dx + 2) * (frame.height / dy + 2) > 10000) throw new Error('Too many tiles')
    for (let j = Math.ceil((-extentY - g.y) / dy); j * dy + g.y < frame.height + extentY; j++) {
      const origin = g.x + (layer.stagger && j % 2 ? dx / 2 : 0)
      for (let i = Math.ceil((-extentX - origin) / dx); i * dx + origin < frame.width + extentX; i++) {
        stamp(origin + i * dx, g.y + j * dy)
      }
    }
  }
  ctx.restore()
  return g
}

export async function prepare(layers: Layer[]) {
  return Promise.all(layers.map(l => l.visible && l.kind === 'image' && l.logo ? loadLogo(l.logo) : undefined))
}

export function paint(ctx: CanvasRenderingContext2D, layers: Layer[], frame: Size, logos: (HTMLImageElement | undefined)[]) {
  const hits: Hit[] = []
  ctx.save()
  ctx.scale(ctx.canvas.width / frame.width, ctx.canvas.height / frame.height)
  const boxes = layers.map((l, i) => {
    if (!l.visible || (l.kind === 'image' ? !logos[i] : !l.text.trim())) return
    return paintLayer(ctx, l, i, frame, hits, logos[i])
  })
  ctx.restore()
  return { hits, boxes }
}

export function contains(hit: Hit, x: number, y: number) {
  const dx = x - hit.x, dy = y - hit.y
  const cos = Math.cos(hit.angle), sin = Math.sin(hit.angle)
  return Math.abs(dx * cos + dy * sin) <= hit.width / 2 && Math.abs(-dx * sin + dy * cos) <= hit.height / 2
}

// Check the actual raster before merging. A fully clipped logo, empty glyphs or a
// lost canvas must never silently turn a watermarked download into an original.
export async function composite(canvas: HTMLCanvasElement, layers: Layer[], frame: Size) {
  const destination = canvas.getContext('2d')
  if (!destination || destination.isContextLost()) throw new Error('Missing image canvas')
  const logos = await prepare(layers)
  const overlay = document.createElement('canvas')
  overlay.width = canvas.width
  overlay.height = canvas.height
  const ctx = overlay.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Missing watermark canvas')
  try {
    for (const [index, layer] of layers.entries()) {
      if (!layer.visible) continue
      ctx.clearRect(0, 0, overlay.width, overlay.height)
      const { boxes } = paint(ctx, [layer], frame, [logos[index]])
      const box = boxes[0]
      if (!box || ctx.isContextLost()) throw new Error('Watermark unavailable')
      const center = Math.floor(box.y * overlay.height / frame.height / 64) * 64
      const strip = Math.min(64, overlay.height)
      let visible = false
      for (let offset = 0; offset < overlay.height; offset += strip) {
        const y = (center + offset) % (Math.ceil(overlay.height / strip) * strip)
        const pixels = ctx.getImageData(0, y, overlay.width, Math.min(strip, overlay.height - y)).data
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i]) { visible = true; break }
        }
        if (visible) break
      }
      if (!visible) throw new Error('Empty watermark')
      destination.drawImage(overlay, 0, 0)
      if (destination.isContextLost()) throw new Error('Image canvas lost')
    }
  } finally { overlay.width = overlay.height = 0 }
}
