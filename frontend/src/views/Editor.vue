<template>
  <div class="flex flex-col h-[calc(100dvh-61px)]">
    <!-- Toolbar -->
    <div class="flex items-center justify-between gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
      <RouterLink to="/" class="flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400">
        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        {{ t('common.back') }}
      </RouterLink>
      <div class="flex items-center gap-2">
        <span v-if="originalSize" class="text-xs tabular-nums text-muted-foreground">
          {{ t('common.original') }} {{ formatSize(originalSize) }}
          <span v-if="processedSize" class="swap inline-block" role="status"> → {{ t('common.processed') }} <span class="text-green-600 dark:text-green-400 font-medium">{{ formatSize(processedSize) }}</span></span>
        </span>
        <Button size="sm" variant="default"
          @click="download"
          :disabled="processing || !cropperReady || !!wm.problem"
          class="text-sm"
        >{{ t('common.download') }}</Button>
      </div>
    </div>

    <div class="editor-workspace flex flex-1 overflow-hidden max-md:flex-col">
      <!-- Cropper Canvas -->
      <div class="flex-1 min-h-0 flex items-center justify-center bg-gray-100 dark:bg-gray-900 overflow-hidden p-4">
        <div ref="cropperHost" :class="{ 'editing-watermark': wm.editing }" class="relative w-full h-full min-w-0 min-h-0">
          <img ref="imgEl" :src="imgSrc" class="max-w-full max-h-full block" style="max-height: calc(100vh - 160px)" @load="initCropper" />
          <WatermarkOverlay v-if="wm.state.enabled && cropperReady" :wm="wm" :crop="crop" :frame="frame" />
        </div>
      </div>

      <!-- Panel -->
      <aside class="editor-settings flex w-80 shrink-0 flex-col border-l bg-card max-md:w-full max-md:h-[57%] max-md:border-t max-md:border-l-0">
        <div class="segments mx-4 mt-4 mb-1 shrink-0" :style="{ '--index': Number(wm.editing) }">
          <button v-for="tab in ['basic', 'tab']" :key="tab"
            class="flex h-8 flex-1 items-center justify-center gap-2 rounded-lg text-sm"
            :class="wm.editing === (tab === 'tab') ? 'text-foreground' : 'text-muted-foreground'"
            :aria-pressed="wm.editing === (tab === 'tab')" @click="wm.editing = tab === 'tab'">
            <SlidersHorizontal v-if="tab === 'basic'" class="size-4" /><Stamp v-else class="size-4" />
            {{ t('wm.' + tab) }}
            <span v-if="tab === 'tab' && wm.state.enabled" class="mark size-1.5 rounded-full bg-primary" />
          </button>
        </div>
        <div v-show="!wm.editing" class="tool-panel min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          <p v-if="watermarkOnly" class="reveal flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-xs font-medium">
            <Stamp class="size-4" />{{ t('wm.only') }} · {{ exportFormat.toUpperCase() }}
          </p>
          <!-- 裁剪 -->
          <section>
            <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold leading-none text-gray-700 dark:text-gray-300">
              <FontAwesomeIcon :icon="faCropSimple" aria-hidden="true" />
              <span>{{ t('editor.cropRatio') }}</span>
            </h3>
            <div class="flex flex-wrap gap-1.5">
              <Button size="sm" v-for="r in ratios" :key="r.label" @click="setRatio(r.value)"
                class="text-xs"
                :variant="currentRatio === r.value ? 'default' : 'outline'"
              >{{ r.label }}</Button>
            </div>
            <div class="mt-2">
              <label class="text-xs text-muted-foreground dark:text-muted-foreground">{{ t('common.photoSize') }}</label>
              <select
                v-model="selectedSizePresetId"
                :disabled="watermarkOnly"
                :aria-label="t('common.photoSize')"
                @change="applySizePreset(selectedSizePresetId)"
                class="mt-0.5 w-full text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PhotoSizeOptions />
              </select>
            </div>
            <div class="mt-2 flex gap-2">
              <div v-for="axis in (['width', 'height'] as const)" :key="axis" class="flex-1">
                <label class="text-xs text-muted-foreground">{{ t('common.' + axis) }}</label>
                <Input v-if="watermarkOnly" :model-value="sourceFrame[axis]" readonly :aria-label="t('common.' + axis)"
                  type="number" class="mt-0.5 w-full bg-muted" />
                <Input v-else v-model="dimensions[axis]" @change="applyCustomSize(axis)" :aria-label="t('common.' + axis)"
                  type="number" min="1" class="mt-0.5 w-full" />
              </div>
            </div>
          </section>

          <!-- 旋转翻转 -->
          <section>
            <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold leading-none text-gray-700 dark:text-gray-300">
              <FontAwesomeIcon :icon="faArrowsRotate" aria-hidden="true" />
              <span>{{ t('editor.transform') }}</span>
            </h3>
            <div class="flex gap-2">
              <Button size="sm" variant="outline" @click="rotate(-90)" class="flex-1 text-xs">
                <FontAwesomeIcon :icon="faArrowRotateLeft" aria-hidden="true" />
                {{ t('editor.counterclockwise') }}
              </Button>
              <Button size="sm" variant="outline" @click="rotate(90)" class="flex-1 text-xs">
                <FontAwesomeIcon :icon="faArrowRotateRight" aria-hidden="true" />
                {{ t('editor.clockwise') }}
              </Button>
            </div>
            <div class="flex gap-2 mt-1.5">
              <Button size="sm" variant="outline" @click="flip('h')" class="flex-1 text-xs">
                <FontAwesomeIcon :icon="faArrowsLeftRight" aria-hidden="true" />
                {{ t('editor.horizontal') }}
              </Button>
              <Button size="sm" variant="outline" @click="flip('v')" class="flex-1 text-xs">
                <FontAwesomeIcon :icon="faArrowsUpDown" aria-hidden="true" />
                {{ t('editor.vertical') }}
              </Button>
            </div>
          </section>

          <!-- 压缩 -->
          <section>
            <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold leading-none text-gray-700 dark:text-gray-300">
              <FontAwesomeIcon :icon="faMinimize" aria-hidden="true" />
              <span>{{ t('common.compression') }}</span>
            </h3>
            <label class="text-xs text-muted-foreground dark:text-muted-foreground">{{ t('common.targetKB') }}</label>
            <Input v-model="maxSizeKB" :disabled="watermarkOnly" :aria-label="t('common.targetKB')" type="number" min="0" class="mt-0.5 w-full" />
            <label class="text-xs text-muted-foreground dark:text-muted-foreground mt-2 block tabular-nums">{{ t('common.quality') }}: {{ quality }}%</label>
            <QualitySlider v-model="quality" :disabled="watermarkOnly" :aria-disabled="watermarkOnly" :label="t('common.quality')" />
          </section>

          <!-- 格式 -->
          <section>
            <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold leading-none text-gray-700 dark:text-gray-300">
              <FontAwesomeIcon :icon="faFileImage" aria-hidden="true" />
              <span>{{ t('common.outputFormat') }}</span>
            </h3>
            <div class="flex gap-1.5">
              <Button size="sm" v-for="f in formats" :key="f" @click="format = f"
                class="flex-1 text-xs uppercase"
                :disabled="watermarkOnly" :aria-pressed="exportFormat === f"
                :variant="exportFormat === f ? 'default' : 'outline'"
              >{{ f }}</Button>
            </div>
          </section>

        </div>
        <WatermarkPanel v-if="wm.editing" :wm="wm" :frame="frame" class="tool-panel min-h-0 flex-1 overflow-y-auto" />
        <footer class="shrink-0 border-t p-4">
          <p v-if="wm.problem || errorMessage" role="alert" class="mb-2 text-sm text-destructive">{{ t(wm.problem || errorMessage) }}</p>
          <Button variant="default" @click="process" :disabled="processing || !cropperReady || !!wm.problem" class="w-full">
            <span :key="String(processing)" class="swap inline-flex items-center gap-2">
              <FontAwesomeIcon :icon="processing ? faSpinner : faWandMagicSparkles" :spin="processing" aria-hidden="true" />
              {{ processing ? t('common.processing') : t('editor.process') }}
            </span>
          </Button>
        </footer>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import PhotoSizeOptions from '@/features/image/PhotoSizeOptions.vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import QualitySlider from '@/components/QualitySlider.vue'
import { Input } from '@/components/ui/input'
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import { SlidersHorizontal, Stamp } from '@lucide/vue'
import WatermarkPanel from '@/features/watermark/WatermarkPanel.vue'
import WatermarkOverlay from '@/features/watermark/WatermarkOverlay.vue'
import { useWatermarks } from '@/features/watermark/useWatermarks'
import { snapshot } from '@/features/watermark/model'
import { composite } from '@/features/watermark/render'
import { canvasBlob, exportWatermark, formats } from '@/features/watermark/export'
import { RouterLink } from 'vue-router'
import Cropper from 'cropperjs'
import { useImageStore } from '@/features/image/imageStore'
import { processImage } from '@/features/image/imageApi'
import { formatSize } from '@/utils/format'
import { findPhotoSizePreset, getPhotoSizeRatio } from '@/features/image/photoSizes'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import {
  faArrowRotateLeft, faArrowRotateRight, faArrowsLeftRight, faArrowsRotate, faArrowsUpDown,
  faCropSimple, faFileImage, faMinimize, faSpinner, faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons'

const { t, locale } = useI18n()
const store = useImageStore()
const wm = useWatermarks(store.currentFile)
const crop = ref({ x: 0, y: 0, width: 1, height: 1 })
const imgEl = ref<HTMLImageElement>()
const cropperHost = ref<HTMLDivElement>()
const cropperReady = ref(false)
const errorMessage = ref('')
const imgSrc = ref('')
const processing = ref(false)
const processedBlob = ref<Blob | null>(null)
const originalSize = ref(0)
const processedSize = ref(0)

// Cropper params
const currentRatio = ref<number | undefined>(undefined)
const outputWidth = ref(0)
const outputHeight = ref(0)
const dimensions = reactive({ width: outputWidth, height: outputHeight })
const selectedSizePresetId = ref('')
let cropper: Cropper | null = null
let cropperResizeObserver: ResizeObserver | null = null

// Compression
const quality = ref(85)
const maxSizeKB = ref(0)
const format = ref('jpg')

const watermarkOnly = computed(() => wm.state.enabled && wm.watermarkOnly)
const exportFormat = computed(() => watermarkOnly.value ? wm.exportFormat : format.value)
const sourceFrame = computed(() => ({
  width: Math.max(1, Math.round(crop.value.width / imageScale())),
  height: Math.max(1, Math.round(crop.value.height / imageScale())),
}))
const frame = computed(() => watermarkOnly.value ? sourceFrame.value : ({
  width: Number(outputWidth.value) || sourceFrame.value.width,
  height: Number(outputHeight.value) || sourceFrame.value.height,
}))
let revision = 0
function invalidate() {
  revision++
  processedBlob.value = null
  processedSize.value = 0
  errorMessage.value = ''
}
const dynamicDate = computed(() => wm.state.enabled &&
  wm.state.layers.some(l => l.visible && l.kind === 'text' && l.text.includes('[date]')))
watch([outputWidth, outputHeight, quality, maxSizeKB, exportFormat, watermarkOnly, () => wm.state.enabled, () => wm.state.layers],
  invalidate, { deep: true, flush: 'sync' })
watch(locale, () => {
  if (dynamicDate.value) invalidate()
}, { flush: 'sync' })

const ratios = computed(() => [
  { label: t('common.free'), value: undefined },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '3:4', value: 3 / 4 },
])

onMounted(() => {
  if (!store.currentFile) return
  originalSize.value = store.currentFile.size
  imgSrc.value = URL.createObjectURL(store.currentFile)

  if (store.preset) {
    currentRatio.value = store.preset.ratio
    maxSizeKB.value = store.preset.maxSizeKB
    format.value = store.preset.format
  }
})

onUnmounted(() => {
  revision++
  cropperResizeObserver?.disconnect()
  cropper?.destroy()
  cropper = null
  if (imgSrc.value) URL.revokeObjectURL(imgSrc.value)
})

async function initCropper() {
  if (!imgEl.value || !cropperHost.value) return
  cropperResizeObserver?.disconnect()
  cropper?.destroy()
  cropperReady.value = false
  errorMessage.value = ''
  const instance = new Cropper(imgEl.value, { container: cropperHost.value })
  cropper = instance
  const image = instance.getCropperImage()!
  const selection = instance.getCropperSelection()!
  image.rotatable = true
  image.scalable = true
  image.translatable = false
  image.initialFit = 'contain'
  selection.precise = true
  selection.aspectRatio = currentRatio.value ?? NaN
  try {
    await image.$ready()
    if (cropper !== instance || !cropperHost.value?.isConnected) return
    centerImage()
    fitSelection()
    syncCrop()
    let resizing = false
    const relativeCrop = () => {
      const bounds = imageBounds()!
      return { x: (selection.x - bounds.x) / bounds.width, y: (selection.y - bounds.y) / bounds.height,
        width: selection.width / bounds.width, height: selection.height / bounds.height }
    }
    let crop = relativeCrop()
    selection.addEventListener('change', (event) => {
      if (resizing) return
      const detail = (event as CustomEvent<{ x: number; y: number; width: number; height: number }>).detail
      const bounds = imageBounds()
      if (!bounds) return
      // Keep the selection inside the visible image, including after rotation.
      const tolerance = 0.5
      if (detail.x < bounds.x - tolerance || detail.y < bounds.y - tolerance ||
          detail.x + detail.width > bounds.x + bounds.width + tolerance ||
          detail.y + detail.height > bounds.y + bounds.height + tolerance) {
        event.preventDefault()
        return
      }
      syncCrop(detail)
      invalidate()
      crop = { x: (detail.x - bounds.x) / bounds.width, y: (detail.y - bounds.y) / bounds.height,
        width: detail.width / bounds.width, height: detail.height / bounds.height }
      if (!selectedSizePresetId.value) {
        const scale = imageScale()
        outputWidth.value = Math.max(1, Math.round(detail.width / scale))
        outputHeight.value = Math.max(1, Math.round(detail.height / scale))
      }
    })
    cropperReady.value = true
    const canvas = instance.getCropperCanvas()!
    let previousWidth = canvas.clientWidth
    let previousHeight = canvas.clientHeight
    cropperResizeObserver = new ResizeObserver(() => {
      const width = canvas.clientWidth, height = canvas.clientHeight
      if (!width || !height || (width === previousWidth && height === previousHeight)) return
      previousWidth = width
      previousHeight = height
      // Resize the preview without changing the crop in source coordinates or
      // the user's requested export dimensions.
      resizing = true
      const output = [outputWidth.value, outputHeight.value] as const
      centerImage()
      const after = imageBounds()!
      selection.$change(after.x + crop.x * after.width, after.y + crop.y * after.height,
        crop.width * after.width, crop.height * after.height)
      ;[outputWidth.value, outputHeight.value] = output
      syncCrop()
      resizing = false
    })
    cropperResizeObserver.observe(canvas)
  } catch {
    errorMessage.value = 'errors.imageLoad'
  }
}

function syncCrop(selection: typeof crop.value | null | undefined = cropper?.getCropperSelection()) {
  if (!selection) return
  const { x, y, width, height } = selection
  crop.value = { x, y, width, height }
}

function centerImage() {
  const image = cropper?.getCropperImage()
  if (!image) return
  // Cropper's $center uses $move, which is disabled by translatable=false.
  // Allow programmatic centering while keeping mouse image dragging disabled.
  const translatable = image.translatable
  image.translatable = true
  image.$center('contain')
  image.translatable = translatable
}

function imageScale() {
  const matrix = cropper?.getCropperImage()?.$getTransform()
  return matrix ? Math.hypot(matrix[0]!, matrix[1]!) || 1 : 1
}

function imageBounds() {
  const image = cropper?.getCropperImage()?.getBoundingClientRect()
  const canvas = cropper?.getCropperCanvas()?.getBoundingClientRect()
  if (!image || !canvas) return null
  return { x: image.left - canvas.left, y: image.top - canvas.top, width: image.width, height: image.height }
}

function fitSelection() {
  const bounds = imageBounds()
  const selection = cropper?.getCropperSelection()
  if (!bounds || !selection) return
  let { width, height } = bounds
  const ratio = currentRatio.value
  if (ratio) {
    if (width / height > ratio) width = height * ratio
    else height = width / ratio
  }
  selection.$change(bounds.x + (bounds.width - width) / 2, bounds.y + (bounds.height - height) / 2, width, height)
  if (!selectedSizePresetId.value) {
    outputWidth.value = Math.max(1, Math.round(width / imageScale()))
    outputHeight.value = Math.max(1, Math.round(height / imageScale()))
  }
}

function setRatio(ratio: number | undefined) {
  currentRatio.value = ratio
  const selection = cropper?.getCropperSelection()
  if (selection) selection.aspectRatio = ratio ?? NaN
  fitSelection()
}

function applyCustomSize(changed: 'width' | 'height') {
  const selection = cropper?.getCropperSelection()
  const bounds = imageBounds()
  if (!selection || !bounds || !cropperReady.value) return
  selectedSizePresetId.value = ''
  let width = Math.max(1, Math.round(Number(outputWidth.value) || 1))
  let height = Math.max(1, Math.round(Number(outputHeight.value) || 1))
  if (currentRatio.value) {
    if (changed === 'width') height = Math.max(1, Math.round(width / currentRatio.value))
    else width = Math.max(1, Math.round(height * currentRatio.value))
  }
  // Requested pixels define the crop at source resolution. If upscaling is
  // requested, keep that output size and fit a crop with the same proportions.
  const scale = imageScale()
  const fit = Math.min(1, bounds.width / (width * scale), bounds.height / (height * scale))
  const cropWidth = width * scale * fit
  const cropHeight = height * scale * fit
  const x = Math.max(bounds.x, Math.min(selection.x + (selection.width - cropWidth) / 2,
    bounds.x + bounds.width - cropWidth))
  const y = Math.max(bounds.y, Math.min(selection.y + (selection.height - cropHeight) / 2,
    bounds.y + bounds.height - cropHeight))
  selection.$change(x, y, cropWidth, cropHeight, NaN)
  outputWidth.value = width
  outputHeight.value = height
}

function applySizePreset(presetId: string) {
  const preset = findPhotoSizePreset(presetId)
  if (!preset) {
    setRatio(undefined)
    return
  }

  outputWidth.value = preset.widthPx
  outputHeight.value = preset.heightPx
  setRatio(getPhotoSizeRatio(preset))
}

function rotate(deg: number) {
  const image = cropper?.getCropperImage()
  invalidate()
  image?.$rotate(`${deg}deg`)
  centerImage()
  fitSelection()
}

function flip(dir: 'h' | 'v') {
  const image = cropper?.getCropperImage()
  if (!image) return
  // Flip in screen coordinates, even after a quarter-turn rotation.
  const [a, b, c, d, e, f] = image.$getTransform() as [number, number, number, number, number, number]
  invalidate()
  image.$setTransform(dir === 'h' ? -a : a, dir === 'v' ? -b : b,
    dir === 'h' ? -c : c, dir === 'v' ? -d : d, e, f)
}

// Keep drag geometry precise. Quantize once in the rotated source's pixel
// grid, then clamp the whole rectangle so rounding never exposes the canvas.
function renderCrop(target: { width: number; height: number }) {
  const image = imgEl.value
  const bounds = imageBounds()
  const matrix = cropper?.getCropperImage()?.$getTransform()
  if (!image || !matrix || !bounds?.width || !bounds.height) throw new Error('Missing crop source')

  // The editor allows only quarter turns and reflections. Removing the preview
  // scale yields a signed permutation, with no trigonometric rounding at edges.
  const scale = imageScale()
  const [a, b, c, d] = matrix.slice(0, 4).map(n => Math.round(n / scale)) as [number, number, number, number]
  const width = b ? image.naturalHeight : image.naturalWidth
  const height = b ? image.naturalWidth : image.naturalHeight
  const w = Math.min(width, sourceFrame.value.width)
  const h = Math.min(height, sourceFrame.value.height)
  const x = Math.max(0, Math.min(width - w, Math.round((crop.value.x - bounds.x) * width / bounds.width)))
  const y = Math.max(0, Math.min(height - h, Math.round((crop.value.y - bounds.y) * height / bounds.height)))

  const canvas = document.createElement('canvas')
  canvas.width = target.width
  canvas.height = target.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.save()
  ctx.scale(canvas.width / w, canvas.height / h)
  ctx.translate(-x, -y)
  ctx.transform(a, b, c, d, a < 0 || c < 0 ? width : 0, b < 0 || d < 0 ? height : 0)
  ctx.drawImage(image, 0, 0)
  ctx.restore() // Watermark layers use output coordinates.
  return canvas
}

async function process() {
  const selection = cropper?.getCropperSelection()
  if (!store.currentFile || !selection || !cropperReady.value || processing.value || wm.problem) return
  processedBlob.value = null
  processedSize.value = 0
  processing.value = true
  errorMessage.value = ''
  const token = revision
  const layers = wm.state.enabled ? snapshot(wm.state.layers) : []
  const size = frame.value
  const settings = {
    outputWidth: outputWidth.value || undefined,
    outputHeight: outputHeight.value || undefined,
    format: format.value,
    quality: quality.value,
    maxSizeKB: maxSizeKB.value || 0,
  }
  try {
    const canvas = renderCrop(layers.length ? size : sourceFrame.value)
    if (layers.length) {
      try {
        await composite(canvas, layers, size)
      } catch {
        if (token === revision) errorMessage.value = 'wm.render'
        return
      }
    }
    if (token !== revision) return
    let blob: Blob
    if (watermarkOnly.value) {
      blob = await exportWatermark(canvas, wm.exportFormat)
    } else {
      const cropped = await canvasBlob(canvas)
      if (token !== revision) return
      blob = await processImage({
        file: new File([cropped], 'crop.png', { type: 'image/png' }), ...settings,
      })
    }
    if (token !== revision) return
    processedBlob.value = blob
    processedSize.value = blob.size
    return blob
  } catch {
    if (token === revision) errorMessage.value = 'errors.imageProcess'
  } finally {
    if (token !== revision && cropper) errorMessage.value = 'wm.changed'
    processing.value = false
  }
}

async function download() {
  if (processing.value || wm.problem) return
  const blob = dynamicDate.value || !processedBlob.value ? await process() : processedBlob.value
  if (!blob || blob !== processedBlob.value || wm.problem) return
  const name = (store.currentFile?.name.replace(/\.[^.]+$/, '') ?? 'image') + `_picpress.${exportFormat.value}`
  const url = URL.createObjectURL(blob)
  triggerDownload(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function triggerDownload(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}
</script>

<style scoped>
.tool-panel { transition: opacity var(--motion-fast); }
@starting-style { .tool-panel { opacity: 0; } }
@media (560px <= width < 768px) and (height < 560px) {
  .editor-workspace { flex-direction: row; }
  .editor-settings { height: 100%; width: min(50%, 320px); }
  .editor-settings .segments { margin-top: 4px; }
  .editor-settings footer { padding: 6px; }
}
.editing-watermark :deep(cropper-canvas) { pointer-events: none; }
.editing-watermark :deep(cropper-selection) { visibility: hidden; }
</style>
