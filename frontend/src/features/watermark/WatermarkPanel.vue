<template>
  <div class="watermark space-y-3 px-4 py-3 text-sm">
    <div class="flex items-center gap-1">
      <label class="mr-auto flex cursor-pointer items-center gap-2 font-semibold">
        <input v-model="wm.state.enabled" type="checkbox" role="switch" :disabled="!wm.ready" @change="wm.selected = true" />
        {{ t('wm.enable') }}
      </label>
      <Button v-for="action in ['undo','redo']" :key="action" size="icon-sm" variant="ghost" :title="t('wm.' + action)"
        :aria-label="t('wm.' + action)" :disabled="action === 'undo' ? !wm.canUndo : !wm.canRedo" @click="wm.undo(action === 'redo')">
        <Undo2 v-if="action === 'undo'" /><Redo2 v-else />
      </Button>
    </div>
    <p v-if="!wm.ready">{{ t('wm.loading') }}</p>
    <template v-else>
      <div v-if="wm.state.enabled" class="reveal space-y-1">
        <label class="flex cursor-pointer items-center gap-2 font-medium">
          <input v-model="wm.watermarkOnly" type="checkbox" role="switch" aria-describedby="watermark-only-hint" />
          {{ t('wm.only') }}
        </label>
        <div v-if="wm.watermarkOnly" class="reveal flex items-center gap-3 pt-1">
          <label for="watermark-format" class="shrink-0 text-xs font-medium">{{ t('wm.exportFormat') }}</label>
          <select id="watermark-format" v-model="wm.formatChoice" class="min-w-0 flex-1 text-sm" aria-describedby="watermark-only-hint">
            <SelectValue />
            <option value="original">{{ t('wm.original') }} ({{ (wm.sourceFormat ?? 'png').toUpperCase() }})</option>
            <option v-for="format in formats" :key="format" :value="format">{{ format === 'webp' ? 'WebP' : format.toUpperCase() }}</option>
          </select>
        </div>
        <p id="watermark-only-hint" class="text-xs leading-relaxed text-muted-foreground">
          <template v-if="!wm.watermarkOnly">{{ t('wm.onlyHint') }}</template>
          <template v-else-if="wm.formatChoice === 'original' && !wm.sourceFormat">{{ t('wm.fallbackFormat') }}</template>
          <template v-else-if="wm.exportFormat === 'jpg'">{{ t('wm.jpgHint') }}</template>
          <template v-else-if="wm.exportFormat === 'avif'">{{ t('wm.avifHint') }}</template>
          <template v-else>{{ t('wm.losslessHint', { format: wm.exportFormat === 'webp' ? 'WebP' : 'PNG' }) }}</template>
        </p>
      </div>
      <TransitionGroup v-if="wm.state.enabled && (wm.state.layers.length > 1 || !layer.visible)" tag="div" name="layer" class="reveal space-y-1">
        <div v-for="{item, i} in orderedLayers" :key="layerKey(item)" class="flex items-center rounded-lg transition-colors"
          :class="{ 'bg-primary/10': i === wm.state.index }">
          <Button variant="ghost" size="icon-sm" :aria-label="t(item.visible ? 'wm.hide' : 'wm.show')" @click="item.visible = !item.visible">
            <Eye v-if="item.visible" class="swap" /><EyeOff v-else class="swap" />
          </Button>
          <button class="h-8 min-w-0 flex-1 truncate text-left" :aria-pressed="i === wm.state.index" @click="wm.select(i)">
            {{ item.kind === 'text' ? item.text || t('wm.text') : item.filename || t('wm.image') }}
          </button>
          <Button size="icon-sm" variant="ghost" :title="t('wm.up')" :aria-label="t('wm.up')" :disabled="i === wm.state.layers.length - 1" @click="wm.select(i); wm.reorder(1)"><ChevronUp /></Button>
          <Button size="icon-sm" variant="ghost" :title="t('wm.down')" :aria-label="t('wm.down')" :disabled="!i" @click="wm.select(i); wm.reorder(-1)"><ChevronDown /></Button>
          <Button size="icon-sm" variant="ghost" :aria-label="t('wm.remove')" @click="wm.select(i); wm.remove()"><Trash2 /></Button>
        </div>
      </TransitionGroup>
      <div v-if="wm.state.enabled" class="segments" :style="{ '--index': kinds.indexOf(layer.kind) }">
        <button v-for="kind in kinds" :key="kind" :aria-pressed="layer.kind === kind" @click="switchKind(kind)">
          <Type v-if="kind === 'text'" /><ImageIcon v-else />{{ t('wm.' + kind) }}
        </button>
      </div>
      <div>
        <div class="mb-1 flex items-center justify-between">
          <span class="font-medium">{{ t(wm.state.enabled && layer.kind === 'image' ? 'wm.templates' : 'wm.presets') }}</span>
          <Button variant="link" size="sm" class="px-0 text-xs" @click="library?.edit()">{{ t('wm.all') }}<ChevronRight /></Button>
        </div>
        <div v-if="!wm.state.enabled || layer.kind === 'text'" class="grid grid-cols-3 gap-2">
          <PresetTile v-for="item in builtins.slice(0, wm.state.enabled ? 3 : 6)" :key="item.label"
            :label="item.label" :layers="item.layers" @click="wm.applyPreset(item.layers[0]!)" />
        </div>
      </div>
      <div v-if="!wm.state.enabled" class="swap space-y-3 border-t pt-4">
        <p class="text-muted-foreground">{{ t('wm.intro') }}</p>
        <Button variant="outline" class="w-full" @click="chooseLogo"><ImageIcon />{{ t('wm.choose') }}</Button>
      </div>
      <template v-else>
        <template v-if="layer.kind === 'text'">
          <div class="swap">
            <div class="mb-1 flex items-center justify-between">
              <label for="wm-text" class="font-medium">{{ t('wm.content') }}</label>
              <Button variant="ghost" size="icon-sm" :title="t('wm.date')" :aria-label="t('wm.date')" @click="layer.text += (layer.text ? '\n' : '') + '[date]'"><CalendarPlus /></Button>
            </div>
            <textarea id="wm-text" v-model="layer.text" :rows="Math.min(5, Math.max(2, layer.text.split('\n').length))" maxlength="2000" class="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2" />
            <p v-if="layer.text.includes('[date]')" class="mt-1 text-xs text-muted-foreground">{{ datedText('[date]') }}</p>
          </div>
          <div>
            <div class="flex items-center gap-1">
              <input ref="fontInput" v-model="layer.font" list="wm-fonts" :placeholder="t('wm.system')" :aria-label="t('wm.font')"
                class="min-w-0 flex-1 rounded-lg border border-input bg-background px-2" :style="{ fontFamily: family(layer.font) }" />
              <datalist id="wm-fonts"><option v-for="font in fonts" :key="font" :value="font" :style="{ fontFamily: family(font) }" /></datalist>
              <Button size="icon-sm" variant="ghost" :title="t('wm.local')" :aria-label="t('wm.local')" @click="listFonts"><List /></Button>
              <Button v-for="style in styles" :key="style" size="icon-sm" :variant="layer[style] ? 'secondary' : 'ghost'"
                :aria-label="t('wm.' + style)" :aria-pressed="layer[style]" @click="layer[style] = !layer[style]">
                <Bold v-if="style === 'bold'" /><Italic v-else />
              </Button>
            </div>
            <p v-if="!hasFont(layer.font) || fontError" class="mt-1 text-xs text-amber-700 dark:text-amber-400">{{ t(!hasFont(layer.font) ? 'wm.fallback' : 'wm.unavailable') }}</p>
          </div>
          <div class="flex items-center justify-between">
            <span>{{ t('wm.color') }}</span>
            <button v-for="color in colors" :key="color" :aria-label="color" class="pressable grid size-8 place-items-center" @click="layer.color = color">
              <span class="size-5 transition-shadow rounded-full border border-black/15" :class="{ 'ring-2 ring-primary ring-offset-2 ring-offset-card': layer.color === color }" :style="{ background: color }" />
            </button>
            <input type="color" v-model="layer.color" class="size-8 cursor-pointer" :aria-label="t('wm.color')" />
          </div>
        </template>
        <div v-else class="swap space-y-2">
          <p v-if="layer.filename" class="truncate">{{ layer.filename }}</p>
          <div class="flex flex-wrap items-center justify-between">
            <Button variant="outline" @click="chooseLogo"><ImageIcon />{{ t(layer.logo ? 'wm.change' : 'wm.choose') }}</Button>
            <label><input type="checkbox" v-model="layer.wash" />{{ t('wm.wash') }}</label>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <span class="mr-auto">{{ t(layer.kind === 'text' ? 'wm.size' : 'wm.logoWidth') }}</span>
          <input v-if="layer.unit !== 'auto'" type="number" min="0.1" :step="layer.unit === 'px' ? 1 : 0.1" v-model.number="layer.size"
            :aria-label="t(layer.kind === 'text' ? 'wm.size' : 'wm.logoWidth')" class="swap w-24" />
          <select :value="layer.unit" :aria-label="t('wm.unit')" @change="convertUnit">
            <SelectValue />
            <option v-if="layer.kind === 'text'" value="auto">{{ t('wm.auto') }}</option>
            <option value="%">%</option><option value="px">px</option>
          </select>
        </div>
        <div class="space-y-2 border-t pt-3">
          <div class="font-medium">{{ t('wm.layout') }}</div>
          <div class="segments" :style="{ '--count': layouts.length, '--index': layouts.indexOf(layer.layout) }">
            <button v-for="mode in layouts" :key="mode" :aria-pressed="layer.layout === mode" @click="setLayout(layer, mode)">{{ t('wm.' + mode) }}</button>
          </div>
          <div v-if="layer.layout === 'corner'" class="segments reveal" :style="{ '--count': corners.length, '--index': corners.indexOf(layer.corner) }">
            <button v-for="corner in corners" :key="corner" :aria-pressed="layer.corner === corner" @click="layer.corner = corner; layer.x = layer.y = null">{{ t('wm.' + corner) }}</button>
          </div>
          <template v-if="layer.layout === 'tile'">
            <label class="reveal flex items-center justify-between">{{ t('wm.density') }}
              <select :value="density" @change="setDensity">
                <SelectValue />
                <option v-for="(gap, name) in gaps" :key="name" :value="gap">{{ t('wm.' + name) }}</option>
                <option value="custom">{{ t('wm.custom') }}</option>
              </select>
            </label>
            <div v-if="density === 'custom'" class="reveal grid grid-cols-2 gap-2 text-xs">
              <label>{{ t('wm.gapX') }}<input v-model.number="layer.gapX" type="number" min="0" class="mt-1 w-full" /></label>
              <label>{{ t('wm.gapY') }}<input v-model.number="layer.gapY" type="number" min="0" class="mt-1 w-full" /></label>
            </div>
            <label><input v-model="layer.stagger" type="checkbox" />{{ t('wm.stagger') }}</label>
          </template>
        </div>
        <div v-for="key in sliders" :key="key">
          <label class="flex items-center justify-between">{{ t('wm.' + key) }}
            <span class="flex items-center gap-1"><input type="number" v-model.number="layer[key]" class="w-20 text-right"
              :min="key === 'opacity' ? 1 : -180" :max="key === 'opacity' ? 100 : 180" @change="normalize(key)" />{{ key === 'opacity' ? '%' : '°' }}</span>
          </label>
          <input type="range" v-model.number="layer[key]" :aria-label="t('wm.' + key)" class="h-6 w-full accent-primary"
            :min="key === 'opacity' ? 1 : -180" :max="key === 'opacity' ? 100 : 180" @pointerdown="startSlider" @lostpointercapture="wm.endDrag" @pointercancel="wm.endDrag" />
        </div>
        <details>
          <summary class="cursor-pointer">{{ t('wm.more') }}</summary>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <label v-for="axis in axes" :key="axis" class="text-xs">
              {{ t('wm.' + axis) }}
              <input type="number" min="0" max="100" step="0.1" class="mt-1 w-full" :value="position(axis)" @change="setPosition(axis, $event)" />
            </label>
          </div>
          <div v-if="layer.kind === 'text'" class="mt-3 flex gap-6">
            <label><input v-model="layer.stroke" type="checkbox" />{{ t('wm.stroke') }}</label>
            <label><input v-model="layer.shadow" type="checkbox" />{{ t('wm.shadow') }}</label>
          </div>
        </details>
        <div class="flex justify-between border-t pt-3">
          <Button size="sm" variant="outline" @click="wm.add"><Plus />{{ t('wm.new') }}</Button>
          <Button size="sm" variant="ghost" :disabled="!!wm.problem" @click="library?.edit('save')"><Bookmark />{{ t('wm.save') }}</Button>
        </div>
      </template>
      <input type="file" class="hidden" ref="picker" accept="image/png,image/jpeg,image/webp" @change="importLogo" />
      <p v-if="wm.storageError" class="text-sm text-destructive">{{ t(wm.storageError) }}</p>
      <WatermarkLibrary ref="library" :wm="wm" :builtins="builtins" />
    </template>
  </div>
</template>
<script setup lang="ts">
import { SelectValue } from '@/components/SelectValue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bold, Bookmark, CalendarPlus, ChevronDown, ChevronRight, ChevronUp, Eye, EyeOff, Image as ImageIcon, Italic, List, Plus, Redo2, Trash2, Type, Undo2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { clamp, defaultFonts, datedText, hasFont, layouts, loadLogo, makeLayer, presets, setLayout, type Layer, type Size } from './model'
import type { Watermarks } from './useWatermarks'
import { formats } from './export'
import PresetTile from './PresetTile.vue'
import WatermarkLibrary from './WatermarkLibrary.vue'

const props = defineProps<{ wm: Watermarks; frame: Size }>()
const { wm } = props
const { t } = useI18n()
const layer = computed(() => wm.active)
// Keys stay with each layer through reordering, without persisting UI ids.
const layerKeys = new WeakMap<Layer, number>()
let nextKey = 0
function layerKey(item: Layer) {
  if (!layerKeys.has(item)) layerKeys.set(item, ++nextKey)
  return layerKeys.get(item)!
}
const orderedLayers = computed(() => wm.state.layers.map((item, i) => ({ item, i })).reverse())
const kinds = ['text', 'image'] as const
const axes = ['x', 'y'] as const
function position(axis: 'x' | 'y') {
  const value = layer.value[axis] ?? wm.anchor[axis]
  return Math.round(value * 1000) / 10
}
function setPosition(axis: 'x' | 'y', e: Event) {
  const input = e.target as HTMLInputElement
  layer.value[axis] = clamp(Number(input.value), 0, 100) / 100
  input.value = String(position(axis))
}
const styles = ['bold', 'italic'] as const
const corners = ['tl', 'tr', 'bl', 'br'] as const
const sliders = ['opacity', 'angle'] as const
const colors = ['#ffffff', '#808080', '#151515', '#cf3030', '#007aff']
const gaps = { sparse: 20, medium: 10, dense: 4 }
const picker = ref<HTMLInputElement>()
const library = ref<InstanceType<typeof WatermarkLibrary>>()
const builtins = computed(() => presets.map(key => ({
  label: key === 'document' || key === 'custom' ? t('wm.' + key) : t('wm.copy.' + key), layers: [makeLayer(key)],
})))
function switchKind(kind: Layer['kind']) {
  const l = layer.value
  if (kind === l.kind) return
  l.kind = kind
  l.unit = kind === 'text' ? 'auto' : '%'
  l.size = kind === 'text' ? 8 : 15
  wm.selected = true
}
let fileRevision = 0
function chooseLogo() { picker.value?.click() }
async function importLogo() {
  const file = picker.value?.files?.[0]
  if (!file) return
  picker.value!.value = ''
  if (!wm.state.enabled) {
    wm.replace([makeLayer()])
    switchKind('image')
  }
  const l = layer.value
  const token = ++fileRevision
  l.logo = undefined
  l.logoInvalid = false
  l.filename = file.name
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error()
    const blob = new Blob([await file.arrayBuffer()], { type: file.type })
    await loadLogo(blob)
    if (token !== fileRevision) return
    l.logo = blob
    wm.selected = true
  } catch {
    if (token === fileRevision) l.logoInvalid = true
  }
}
function convertUnit(e: Event) {
  const l = layer.value
  const base = l.kind === 'image' ? props.frame.width : Math.min(props.frame.width, props.frame.height)
  const px = l.unit === 'auto' ? wm.activeSize || base * .08 : l.unit === '%' ? base * l.size / 100 : l.size
  l.unit = (e.target as HTMLSelectElement).value as Layer['unit']
  if (l.unit === 'px') l.size = Math.max(1, Math.round(px))
  if (l.unit === '%') l.size = clamp(Math.round(px / base * 1000) / 10, .1, 100)
}
const fontInput = ref<HTMLInputElement>()
const fonts = ref(defaultFonts.filter(hasFont))
const fontError = ref(false)
function family(name: string) { return name ? JSON.stringify(name) + ', system-ui' : 'system-ui' }
async function listFonts() {
  try {
    const api = window as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> }
    const found = await api.queryLocalFonts?.()
    if (!found?.length) throw new Error()
    fonts.value = [...new Set(found.map(item => item.family))].sort()
    fontError.value = false
    fontInput.value?.focus()
    fontInput.value?.showPicker?.()
  } catch { fontError.value = true }
}
const custom = ref(false)
const density = computed(() => {
  const l = layer.value
  return !custom.value && l.gapX === l.gapY && Object.values(gaps).includes(l.gapX) ? l.gapX : 'custom'
})
function setDensity(e: Event) {
  const value = (e.target as HTMLSelectElement).value
  custom.value = value === 'custom'
  if (!custom.value) layer.value.gapX = layer.value.gapY = Number(value)
}
function startSlider(e: PointerEvent) {
  const input = e.currentTarget as HTMLInputElement
  input.setPointerCapture(e.pointerId)
  wm.beginDrag()
}
function normalize(key: 'opacity' | 'angle') {
  layer.value[key] = key === 'opacity' ? clamp(+layer.value[key], 1, 100) : clamp(+layer.value[key], -180, 180)
}
</script>
<style scoped>
.layer-move { transition: transform var(--motion-standard); }
.layer-enter-active { transition: opacity var(--motion-fast); }
.layer-enter-from { opacity: 0; }
.watermark { background: var(--card); }
.segments button { min-height: 31px; line-height: 16px; padding: 2px; border-radius: 8px; font-size: 13px; display: flex; justify-content: center; align-items: center; gap: 5px; }
.segments svg { width: 16px; }
input[type=number], input[list] { height: 32px; border-radius: 8px; border: 1px solid var(--input); background: var(--background); padding: 0 8px; }
input[type=checkbox]:not([role=switch]) { vertical-align: middle; margin-right: 6px; }
</style>
