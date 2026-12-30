<template>
  <div class="absolute z-10 touch-none" :class="{ 'pointer-events-none': !wm.editing }" :style="placement"
    @pointerdown="start($event, 'move')" @pointermove="move" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish">
    <canvas ref="canvas" class="block size-full" data-testid="watermark-preview" />
    <template v-if="wm.editing && wm.selected && box">
      <div class="pointer-events-none absolute border border-white/90 shadow-[0_0_0_1px_#0005]" :style="outline" />
      <button v-for="handle in handles" :key="handle.action" type="button" :aria-label="t('wm.' + handle.action)"
        class="absolute grid size-6 -translate-1/2 place-items-center rounded-full border border-white bg-primary text-white shadow-md"
        :style="handle.style" @pointerdown.stop="start($event, handle.action)">
        <RotateCw v-if="handle.action === 'rotate'" class="size-3.5" /><MoveDiagonal2 v-else class="size-3.5" />
      </button>
      <div v-if="guideX !== null" class="absolute inset-y-0 w-px bg-sky-400" :style="{ left: guideX + '%' }" />
      <div v-if="guideY !== null" class="absolute inset-x-0 h-px bg-sky-400" :style="{ top: guideY + '%' }" />
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useDevicePixelRatio } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { RotateCw, MoveDiagonal2 } from '@lucide/vue'
import { contains, paint, prepare, type Hit, type Geometry } from './render'
import { clamp, snapshot, type Size } from './model'
import type { Watermarks } from './useWatermarks'

const props = defineProps<{ wm: Watermarks; crop: Size & { x: number; y: number }; frame: Size }>()
const { wm } = props
const { t, locale } = useI18n()
const canvas = ref<HTMLCanvasElement>()
const placement = computed(() => ({
  left: props.crop.x + 'px', top: props.crop.y + 'px',
  width: props.crop.width + 'px', height: props.crop.height + 'px',
}))
const sx = computed(() => props.crop.width / props.frame.width)
const sy = computed(() => props.crop.height / props.frame.height)
const boxes = shallowRef<(Geometry | undefined)[]>([])
const box = computed(() => boxes.value[wm.state.index])
let hits: Hit[] = []
watch(box, value => {
  wm.activeSize = value?.size ?? 0
  if (value) wm.anchor = { x: value.x / props.frame.width, y: value.y / props.frame.height }
})
const outline = computed(() => {
  const b = box.value!
  return {
    left: b.x * sx.value + 'px', top: b.y * sy.value + 'px',
    width: b.width * sx.value + 'px', height: b.height * sy.value + 'px',
    transform: 'translate(-50%, -50%) rotate(' + b.angle + 'rad)',
  }
})
const handles = computed(() => {
  const b = box.value!
  return (['rotate', 'resize'] as const).map(action => {
    const dx = action === 'rotate' ? 0 : b.width / 2
    const dy = action === 'rotate' ? -b.height / 2 - 26 / sy.value : b.height / 2
    const x = b.x + dx * Math.cos(b.angle) - dy * Math.sin(b.angle)
    const y = b.y + dx * Math.sin(b.angle) + dy * Math.cos(b.angle)
    return { action, style: { left: clamp(x * sx.value, 0, props.crop.width) + 'px', top: clamp(y * sy.value, 0, props.crop.height) + 'px' } }
  })
})

const { pixelRatio } = useDevicePixelRatio()
let frameId = 0, generation = 0
watch([() => wm.state.layers, () => props.crop, () => props.frame, locale, canvas, pixelRatio], () => {
  // Coalesce input instead of cancelling a frame that is about to paint.
  generation++
  if (frameId) return
  frameId = requestAnimationFrame(async () => {
    frameId = 0
    const token = generation
    const el = canvas.value
    if (!el) return
    const layers = snapshot(wm.state.layers)
    try {
      const logos = await prepare(layers)
      if (token !== generation) return
      const width = Math.max(1, Math.round(props.crop.width * pixelRatio.value))
      const height = Math.max(1, Math.round(props.crop.height * pixelRatio.value))
      if (el.width !== width) el.width = width
      if (el.height !== height) el.height = height
      const ctx = el.getContext('2d')!
      ctx.clearRect(0, 0, width, height)
      const result = paint(ctx, layers, props.frame, logos)
      boxes.value = result.boxes
      hits = result.hits
      wm.renderError = ''
    } catch {
      if (token !== generation) return
      el.width = el.width
      boxes.value = []
      hits = []
      wm.renderError = 'wm.render'
    }
  })
}, { deep: true, immediate: true, flush: 'sync' })

const guideX = ref<number | null>(null), guideY = ref<number | null>(null)
let drag: { id: number; action: 'move' | 'rotate' | 'resize'; x: number; y: number; b: Geometry } | undefined
function point(e: PointerEvent) {
  const rect = canvas.value!.getBoundingClientRect()
  return { x: (e.clientX - rect.left) / sx.value, y: (e.clientY - rect.top) / sy.value }
}
function start(e: PointerEvent, action: 'move' | 'rotate' | 'resize') {
  if (drag || e.button !== 0 || !wm.editing) return
  const { x, y } = point(e)
  if (action === 'move') {
    const hit = [...hits].reverse().find(h => contains(h, x, y))
    if (!hit) { wm.selected = false; return }
    wm.select(hit.index)
  }
  if (!box.value) return
  e.preventDefault()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  canvas.value!.setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, action, x, y, b: box.value }
  wm.beginDrag()
}
function snap(value: number, extent: number, length: number, scale: number) {
  for (const target of [length / 2, extent, length - extent]) {
    if (Math.abs(value - target) * scale < 5 && extent <= length / 2) {
      return { position: target / length, line: target === length / 2 ? 50 : target === extent ? 0 : 100 }
    }
  }
  return { position: clamp(value / length, 0, 1), line: null }
}
function move(e: PointerEvent) {
  const { x, y } = point(e)
  if (!drag) {
    canvas.value!.style.cursor = hits.some(h => contains(h, x, y)) ? 'move' : 'default'
    return
  }
  if (drag.id !== e.pointerId) return
  const { b } = drag, { width, height } = props.frame
  const l = wm.active
  if (drag.action === 'move') {
    const horizontal = snap(b.x + x - drag.x, b.extentX, width, sx.value)
    const vertical = snap(b.y + y - drag.y, b.extentY, height, sy.value)
    l.x = horizontal.position
    l.y = vertical.position
    guideX.value = horizontal.line
    guideY.value = vertical.line
  } else if (drag.action === 'rotate') {
    const delta = Math.atan2(y - b.y, x - b.x) - Math.atan2(drag.y - b.y, drag.x - b.x)
    l.angle = Math.round(((b.angle + delta) * 180 / Math.PI + 900) % 360 - 180)
  } else {
    const ratio = Math.hypot(x - b.x, y - b.y) / Math.max(1, Math.hypot(drag.x - b.x, drag.y - b.y))
    const base = l.kind === 'image' ? width : Math.min(width, height)
    if (l.unit === 'auto') l.unit = '%'
    l.size = l.unit === 'px' ? clamp(Math.round(b.size * ratio), 1, Math.max(width, height))
      : clamp(Math.round(b.size * ratio / base * 1000) / 10, .1, 100)
  }
}
function finish() {
  if (!drag) return
  drag = undefined
  guideX.value = guideY.value = null
  wm.endDrag()
}
function keydown(e: KeyboardEvent) {
  if (!wm.editing || e.isComposing || e.defaultPrevented || document.querySelector('[role=dialog]') ||
    (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable=true]'))) return
  if (!box.value || !wm.selected) return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    wm.remove()
    return
  }
  if (!e.key.startsWith('Arrow')) return
  e.preventDefault()
  const step = e.shiftKey ? 10 : 1
  const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
  const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0
  wm.active.x = clamp((wm.active.x ?? box.value.x / props.frame.width) + dx / props.frame.width, 0, 1)
  wm.active.y = clamp((wm.active.y ?? box.value.y / props.frame.height) + dy / props.frame.height, 0, 1)
}
window.addEventListener('keydown', keydown)
onUnmounted(() => {
  generation++
  cancelAnimationFrame(frameId)
  finish()
  window.removeEventListener('keydown', keydown)
})
</script>
