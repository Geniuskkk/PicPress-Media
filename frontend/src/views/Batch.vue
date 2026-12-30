<template>
  <div
    class="flex flex-col h-[calc(100vh-61px)] relative"
    @dragover.prevent="pageDragging = true"
    @dragleave.self="pageDragging = false"
    @drop.prevent="onPageDrop"
  >
    <!-- Drag overlay -->
    <div
      v-if="pageDragging"
      class="absolute inset-0 z-50 flex items-center justify-center bg-blue-500/20 border-2 border-dashed border-blue-500 pointer-events-none"
    >
      <div class="text-center">
        <Images class="mx-auto size-16 text-primary" :stroke-width="1.5" aria-hidden="true" />
        <p class="mt-3 text-lg font-semibold text-blue-600 dark:text-blue-400">{{ t('batch.drop') }}</p>
      </div>
    </div>
    <div class="workspace">
      <main class="relative flex min-w-0 min-h-0 flex-1 flex-col bg-muted/25">
        <header class="flex shrink-0 items-center gap-2 px-4 py-3" :class="{ 'border-b bg-background': items.length }">
          <Button variant="ghost" size="sm" class="h-9 px-1 text-muted-foreground" as-child>
            <RouterLink to="/" :aria-label="t('common.back')" :title="t('common.back')"><ChevronLeft />{{ t('common.back') }}</RouterLink>
          </Button>
          <div :class="items.length ? 'min-w-0' : 'empty-import'">
            <template v-if="!items.length">
              <Images class="mb-5 size-14 text-primary" :stroke-width="1.4" aria-hidden="true" />
              <h1 class="text-xl font-semibold">{{ t('batch.empty') }}</h1>
              <p class="mt-2 mb-6 text-sm text-muted-foreground">{{ t('batch.emptyHint') }}</p>
            </template>
            <ImageImport ref="importer" class="import-actions" :existing="items" :disabled="processing || downloading"
              :primary="!items.length" quiet-success @imported="appendSources">
              <template #images><ImagePlus /></template>
              <template #folder><FolderPlus /></template>
            </ImageImport>
          </div>
          <select :value="store.batchView" :aria-label="t('batch.view')" class="ml-auto shrink-0 pr-2 text-sm" @change="changeView">
            <option value="flat">{{ t('common.flat') }}</option>
            <option value="folders">{{ t('common.folders') }}</option>
          </select>
          <Button v-if="items.length" :variant="allReady ? 'default' : 'outline'" :disabled="!allReady || downloading || processing" @click="downloadAll"
            :title="t('batch.downloadAll')" :aria-label="downloading ? t('batch.packing') : t('batch.downloadAll')">
            <Download />
            <span class="download-label">{{ downloading ? t('batch.packing') : t('batch.downloadAll') }}</span>
            <span class="download-short">{{ t('common.allImages') }}</span>
          </Button>
        </header>
        <p v-if="message" role="status" class="px-4 py-2 text-sm text-amber-700 dark:text-amber-400">{{ t(message) }}</p>
        <div v-if="!items.length" class="mx-5 mb-5 flex-1 rounded-2xl border-2 border-dashed border-input/75"></div>
        <div v-else class="flex min-h-0 flex-1">
          <aside v-if="store.batchView === 'folders'" :aria-label="t('batch.tree')" class="tree shrink-0 space-y-1 overflow-auto border-r bg-background p-2">
            <Button size="sm" class="w-full justify-start" :variant="activeFolder === null ? 'secondary' : 'ghost'" @click="activeFolder = null">
              <Images />{{ t('common.allImages') }}
            </Button>
            <Button size="sm" v-if="hasLooseImages" class="w-full justify-start" :variant="activeFolder === '' ? 'secondary' : 'ghost'" @click="activeFolder = ''">{{ t('common.loose') }}</Button>
            <FolderTree :nodes="folderTree" :selected="activeFolder" @select="activeFolder = $event" />
          </aside>
          <div class="collection flex min-w-0 flex-1 flex-col">
            <div class="selection-tools flex shrink-0 items-center gap-1 px-4 py-2 text-sm">
              <div class="mr-auto min-w-0">
                <p v-if="filtered" class="truncate font-medium" :title="activeFolder || t('common.loose')">
                  {{ activeFolder || t('common.loose') }} · {{ visibleItems.length }}
                </p>
                <p class="tabular-nums" :class="filtered ? 'text-xs text-muted-foreground' : 'font-medium'">
                  {{ t('batch.count', { count: items.length }) }}<template v-if="selectedIndices.size">{{ t('batch.selected', { count: selectedIndices.size }) }}</template>
                </p>
              </div>
              <Button v-if="visibleItems.length" size="sm" variant="ghost" :aria-label="t('batch.selectAll')" :title="t('batch.selectVisible')" @click="selectAll">
                <ListChecks /><span class="select-label">{{ filtered ? t('batch.selectVisible') : t('batch.selectAll') }}</span>
              </Button>
              <template v-if="selectedIndices.size">
                <Button size="icon-sm" variant="ghost" :title="t('batch.clear')" :aria-label="t('batch.clear')" @click="clearSelection"><X /></Button>
                <Button size="icon-sm" variant="ghost" :title="t('batch.delete')" :aria-label="t('batch.delete')" :disabled="processing || downloading" class="hover:text-destructive" @click="deleteSelected"><Trash2 /></Button>
                <Button size="sm" variant="outline" :disabled="!selectedReady || downloading || processing"
                  :title="t('batch.downloadSelected')" :aria-label="downloading ? t('batch.packing') : t('batch.downloadSelected')" @click="downloadSelected">
                  <Download />
                  <span class="download-label">{{ downloading ? t('batch.packing') : t('batch.downloadSelected') }}</span>
                  <span class="download-short">{{ t('batch.selection') }}</span>
                </Button>
              </template>
            </div>
            <div class="gallery min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <p v-if="!visibleItems.length" class="py-12 text-center text-sm text-muted-foreground">{{ t('batch.noDirect') }}</p>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-3">
                <div v-for="{ item, index: i } in visibleItems" :key="item.id"
                  class="relative overflow-hidden rounded-xl border-2 bg-card text-sm shadow-xs transition-colors"
                  :class="selectedIndices.has(i) ? 'border-primary' : 'border-transparent hover:border-input'">
                  <button type="button" class="block w-full text-left after:absolute after:inset-0 focus-visible:outline-offset-[-3px]"
                    :aria-label="item.relativePath" :aria-pressed="selectedIndices.has(i)"
                    :title="item.relativePath" @click="toggleSelect(i, $event)">
                    <img :src="item.preview" :alt="item.file.name" loading="lazy" class="aspect-square w-full bg-muted object-cover" />
                    <span class="block truncate px-2 pt-1.5">{{ item.file.name }}</span>
                    <span v-if="selectedIndices.has(i)" class="absolute right-2 top-2 rounded-full bg-primary p-1 text-white ring-2 ring-white"><Check class="size-3.5" /></span>
                  </button>
                  <div class="flex h-8 items-center gap-2 px-2 text-xs">
                    <span v-if="!filtered && parentDirectory(item.relativePath)" class="truncate text-muted-foreground">{{ parentDirectory(item.relativePath).split('/').pop() }}</span>
                    <span class="ml-auto shrink-0" :class="{
                      'text-muted-foreground': item.status === 'pending',
                      'text-blue-700 dark:text-blue-400': item.status === 'processing',
                      'text-green-700 dark:text-green-400': item.status === 'done',
                      'text-destructive': item.status === 'error',
                    }">
                      <template v-if="item.status === 'pending'">{{ formatSize(item.file.size) }}</template>
                      <template v-else-if="item.status === 'processing'">{{ t('common.processing') }}</template>
                      <template v-else-if="item.status === 'done'">{{ formatSize(item.resultSize!) }} ✓</template>
                      <template v-else>{{ t('common.failed') }}</template>
                    </span>
                    <Button v-if="item.status === 'done'" size="icon-sm" class="relative -mx-1" variant="link" :aria-label="t('common.download')" :title="t('common.download')" :disabled="processing || downloading" @click="downloadOne(item)"><Download /></Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <aside class="settings" :aria-label="t('batch.settings')">
        <div class="settings-body">
          <section class="dimensions">
            <h2><Scaling />{{ t('batch.dimensions') }}</h2>
            <label class="field">
              {{ t('common.photoSize') }}
              <select v-model="selectedSizePresetId" :title="presetTitle" @change="applyBatchSizePreset">
                <option value="">{{ t('common.custom') }}</option>
                <option v-for="preset in photoSizePresets" :key="preset.id" :value="preset.id">{{ formatPhotoSizeLabel(preset) }}</option>
              </select>
            </label>
            <label class="field">
              {{ t('common.ratio') }}
              <select v-model="batchRatio" @change="markCustomSize">
                <option :value="undefined">{{ t('common.free') }}</option>
                <option v-if="presetRatio && presetRatio !== 1" :value="presetRatio">{{ t('batch.preset') }}</option>
                <option :value="1">1:1</option>
                <option :value="4/3">4:3</option>
                <option :value="16/9">16:9</option>
                <option :value="9/16">9:16</option>
              </select>
            </label>
            <div class="field full-width">
              {{ t('batch.pixels') }}
              <div class="pixel-pair" @input="markCustomSize">
                <Input v-model="batchWidth" :aria-label="t('common.outputWidth')" :placeholder="t('batch.auto')" type="number" min="1" />
                <X class="size-3.5 justify-self-center" aria-hidden="true" />
                <Input v-model="batchHeight" :aria-label="t('common.outputHeight')" :placeholder="t('batch.auto')" type="number" min="1" />
              </div>
            </div>
          </section>
          <section class="compression">
            <h2><SlidersHorizontal />{{ t('common.compression') }}</h2>
            <label class="field">
              {{ t('common.outputFormat') }}
              <select v-model="batchFormat">
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="avif">AVIF</option>
              </select>
            </label>
            <div class="field">
              <span class="flex items-center justify-between">
                <label for="target-kb">{{ t('batch.target') }}</label>
                <label class="-my-1.5 cursor-pointer py-1.5" :title="t('batch.limit')">
                  <input class="block" type="checkbox" role="switch" :aria-label="t('batch.limit')" :checked="isSizeLimitEnabled" @change="toggleLimit" />
                </label>
              </span>
              <span class="relative">
                <Input id="target-kb" v-model="batchMaxKB" @blur="normalizeLimit" :aria-label="t('common.targetKB')" type="number" min="0" :placeholder="t('batch.unlimited')" :class="{ 'pr-9': isSizeLimitEnabled }" />
                <span v-if="isSizeLimitEnabled" class="pointer-events-none absolute right-3 top-2 text-sm text-muted-foreground">KB</span>
              </span>
            </div>
            <div class="field full-width" :title="isSizeLimitEnabled ? t('batch.qualityTip') : undefined">
              <div class="flex justify-between gap-1">
                <span>{{ t('common.quality') }}</span>
                <span class="tabular-nums text-foreground" aria-live="polite">{{ isSizeLimitEnabled ? t('batch.autoQuality', { value: batchQuality }) : batchQuality + '%' }}</span>
              </div>
              <QualitySlider v-model="batchQuality" :label="t('common.quality')" :disabled="isSizeLimitEnabled" class="h-9" />
            </div>
          </section>
        </div>
        <footer>
          <p v-if="filtered || selectedIndices.size" class="mb-2 text-center text-xs text-muted-foreground">{{ t('batch.scope') }}</p>
          <Button class="w-full" :variant="pendingCount || processing ? 'default' : 'secondary'" @click="processAll" :disabled="processing || downloading || !pendingCount">
            <LoaderCircle v-if="processing" class="animate-spin" />
            <Check v-else-if="items.length && !pendingCount" />
            {{ processLabel }}
          </Button>
        </footer>
      </aside>
    </div>
    <AppDialog :open="exportOpen" :title="t('batch.export')" @close="closeExport">
      <p class="text-sm mb-4">{{ t('batch.exportSummary', { count: exportCount, failed: exportFailures, images: t('common.images', { count: exportCount }), failures: t('common.failedImages', { count: exportFailures }) }) }}</p>
      <fieldset class="space-y-3">
        <legend class="text-sm font-medium mb-2">{{ t('batch.exportLayout') }}</legend>
        <label class="flex gap-2"><input v-model="exportLayout" type="radio" name="export-layout" value="flat" />{{ t('batch.exportFlat') }}</label>
        <label class="flex gap-2"><input v-model="exportLayout" type="radio" name="export-layout" value="folders" />{{ t('batch.exportFolders') }}</label>
        <p class="text-xs text-muted-foreground">{{ t('batch.exportHint') }}</p>
      </fieldset>
      <template #footer>
        <Button size="sm" variant="outline" @click="closeExport">{{ t('common.cancel') }}</Button>
        <Button size="sm" variant="default" @click="exportZip">{{ t('batch.export') }}</Button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
import { Check, ChevronLeft, Download, FolderPlus, ImagePlus, Images, ListChecks, LoaderCircle, Scaling, SlidersHorizontal, Trash2, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import QualitySlider from '@/components/QualitySlider.vue'
import { Input } from '@/components/ui/input'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import JSZip from 'jszip'
import ImageImport from '@/features/image/ImageImport.vue'
import AppDialog from '@/components/AppDialog.vue'
import FolderTree from '@/features/batch/FolderTree.vue'
import { useImageStore } from '@/features/image/imageStore'
import { processImage } from '@/features/image/imageApi'
import { formatSize } from '@/utils/format'
import { readLayout, writePreference } from '@/features/image/batchPreferences'
import { exportPaths, parentDirectory, type ImageSource } from '@/features/image/batchFiles'
import { buildFolderTree } from '@/features/batch/folderTree'
import { findPhotoSizePreset, formatPhotoSizeLabel, getPhotoSizeRatio, photoSizePresets } from '@/features/image/photoSizes'

const { t } = useI18n()

const store = useImageStore()
interface BatchItem extends ImageSource {
  preview: string
  status: 'pending' | 'processing' | 'done' | 'error'
  blob?: Blob
  resultSize?: number
  outputFormat: string
}
const items = ref<BatchItem[]>([])
const importer = ref<InstanceType<typeof ImageImport>>()
const pageDragging = ref(false)
const selectedIndices = ref<Set<number>>(new Set())
const lastClickedIndex = ref<number | null>(null)
const activeFolder = ref<string | null>(null)
const message = ref('')
const batchRatio = ref<number | undefined>(undefined)
const batchWidth = ref<number | ''>('')
const batchHeight = ref<number | ''>('')
const batchMaxKB = ref<number | ''>(300)
const batchQuality = ref(85)
const batchFormat = ref('jpg')
const selectedSizePresetId = ref('')
const processing = ref(false)
const downloading = ref(false)
const exportOpen = ref(false)
const exportItems = ref<BatchItem[]>([])
const exportLayout = ref(readLayout('export', 'folders'))
const exportSelected = ref(false)
const exportCount = computed(() => exportItems.value.filter(item => item.status === 'done').length)
const exportFailures = computed(() => exportItems.value.filter(item => item.status === 'error').length)
const isSizeLimitEnabled = computed(() => Number(batchMaxKB.value) > 0)
const filtered = computed(() => store.batchView === 'folders' && activeFolder.value !== null)
const preset = computed(() => findPhotoSizePreset(selectedSizePresetId.value))
const presetTitle = computed(() => preset.value && formatPhotoSizeLabel(preset.value))
const presetRatio = computed(() => preset.value && getPhotoSizeRatio(preset.value))
const pendingCount = computed(() => items.value.filter(item => item.status === 'pending' || item.status === 'error').length)
const processLabel = computed(() => {
  if (!items.value.length) return t('batch.start')
  if (processing.value) return t('common.processing')
  if (!pendingCount.value) return t('batch.done')
  return t('batch.process', { count: pendingCount.value })
})
const isReady = (list: BatchItem[]) => list.some(item => item.status === 'done') && list.every(item => item.status === 'done' || item.status === 'error')
const allReady = computed(() => isReady(items.value))
const selectedItems = computed(() => items.value.filter((_, index) => selectedIndices.value.has(index)))
const selectedReady = computed(() => isReady(selectedItems.value))
const folderTree = computed(() => buildFolderTree(items.value))
const hasLooseImages = computed(() => items.value.some(item => !parentDirectory(item.relativePath)))
const visibleItems = computed(() => items.value.map((item, index) => ({ item, index })).filter(({ item }) =>
  store.batchView === 'flat' || activeFolder.value === null || parentDirectory(item.relativePath) === activeFolder.value))

function makeItem(source: ImageSource): BatchItem {
  return { ...source, preview: URL.createObjectURL(source.file), status: 'pending', outputFormat: '' }
}
onMounted(() => { items.value = store.batchSources.map(makeItem) })
onUnmounted(() => { items.value.forEach(item => URL.revokeObjectURL(item.preview)) })

function changeView(event: Event) {
  store.setBatchView((event.target as HTMLSelectElement).value === 'folders' ? 'folders' : 'flat')
  lastClickedIndex.value = null
}
function syncSources() {
  store.setBatchSources(items.value.map(({ id, file, relativePath, rootId }) => ({ id, file, relativePath, rootId })))
}
function appendSources(sources: ImageSource[]) {
  items.value = items.value.concat(sources.map(makeItem))
  syncSources()
}
function onPageDrop(event: DragEvent) {
  pageDragging.value = false
  if (processing.value || downloading.value) {
    message.value = 'batch.wait'
    return
  }
  importer.value?.onDrop(event)
}
function toggleSelect(index: number, event: MouseEvent) {
  const next = new Set(selectedIndices.value)
  const visible = visibleItems.value.map(entry => entry.index)
  const anchor = lastClickedIndex.value === null ? -1 : visible.indexOf(lastClickedIndex.value)
  const end = visible.indexOf(index)
  if (event.shiftKey && anchor >= 0) {
    const range = visible.slice(Math.min(anchor, end), Math.max(anchor, end) + 1)
    const deselect = range.every(i => next.has(i))
    for (const i of range) deselect ? next.delete(i) : next.add(i)
  } else {
    next.has(index) ? next.delete(index) : next.add(index)
    lastClickedIndex.value = index
  }
  selectedIndices.value = next
}
function selectAll() {
  selectedIndices.value = new Set([...selectedIndices.value, ...visibleItems.value.map(entry => entry.index)])
}
function clearSelection() {
  selectedIndices.value = new Set()
  lastClickedIndex.value = null
}
function deleteSelected() {
  if (processing.value || downloading.value) return
  items.value.filter((_, i) => selectedIndices.value.has(i)).forEach(item => URL.revokeObjectURL(item.preview))
  items.value = items.value.filter((_, i) => !selectedIndices.value.has(i))
  syncSources()
  clearSelection()
  if (activeFolder.value !== null && !items.value.some(item => parentDirectory(item.relativePath) === activeFolder.value || item.relativePath.startsWith(activeFolder.value + '/'))) activeFolder.value = null
}
async function processAll() {
  if (processing.value || downloading.value) return
  processing.value = true
  message.value = ''
  const settings = {
    outputWidth: batchWidth.value || undefined,
    outputHeight: batchHeight.value || undefined,
    format: batchFormat.value,
    quality: batchQuality.value,
    maxSizeKB: batchMaxKB.value || 0,
  }
  try {
    for (const item of items.value) {
      if (item.status === 'done') continue
      item.status = 'processing'
      try {
        const blob = await processImage({ file: item.file, ...settings })
        item.blob = blob
        item.resultSize = blob.size
        item.outputFormat = settings.format
        item.status = 'done'
      } catch { item.status = 'error' }
    }
  } finally { processing.value = false }
}
let previousLimit = 300
function normalizeLimit() {
  if (Number(batchMaxKB.value) <= 0) batchMaxKB.value = ''
}
function toggleLimit() {
  if (batchMaxKB.value && batchMaxKB.value > 0) {
    previousLimit = batchMaxKB.value
    batchMaxKB.value = ''
  } else {
    batchMaxKB.value = previousLimit
  }
}
function applyBatchSizePreset() {
  if (!preset.value) {
    batchRatio.value = undefined
    return
  }
  batchWidth.value = preset.value.widthPx
  batchHeight.value = preset.value.heightPx
  batchRatio.value = presetRatio.value
}
function markCustomSize() {
  if (!preset.value) return
  if (batchRatio.value === presetRatio.value) batchRatio.value = undefined
  selectedSizePresetId.value = ''
}
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  // Leave the URL alive until the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function downloadOne(item: BatchItem) {
  if (!item.blob || processing.value || downloading.value) return
  const successful = items.value.filter(entry => entry.status === 'done')
  const name = exportPaths(successful, 'flat')[successful.indexOf(item)]
  if (name) saveBlob(item.blob, name)
}
function openExport(selected: boolean) {
  if (processing.value || downloading.value) return
  const list = selected ? selectedItems.value : items.value
  if (!isReady(list)) return
  exportItems.value = [...list]
  exportSelected.value = selected
  exportLayout.value = readLayout('export', 'folders')
  exportOpen.value = true
}
function closeExport() {
  exportOpen.value = false
  exportItems.value = []
}
function downloadSelected() { openExport(true) }
function downloadAll() { openExport(false) }
async function exportZip() {
  if (processing.value || downloading.value) return
  exportOpen.value = false
  downloading.value = true
  message.value = ''
  try {
    const successful = exportItems.value.filter(item => item.status === 'done' && item.blob)
    const paths = exportPaths(successful, exportLayout.value)
    const zip = new JSZip()
    successful.forEach((item, index) => zip.file(paths[index]!, item.blob!))
    const content = await zip.generateAsync({ type: 'blob' })
    saveBlob(content, exportSelected.value ? 'picpress_selected.zip' : 'picpress_batch.zip')
    writePreference('export', exportLayout.value)
  } catch { message.value = 'batch.zipError' }
  finally { downloading.value = false; exportItems.value = [] }
}
</script>

<style scoped>
.workspace { display: flex; height: 100%; min-height: 0; }
.empty-import {
  position: absolute;
  inset: 60px 20px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.import-actions { justify-content: center; }
.import-actions :deep(button) { height: 36px; padding-inline: 14px; }
.import-actions :deep([role=status]) { flex-basis: 100%; }
.tree { width: clamp(160px, 15vw, 208px); }
.collection { container-type: inline-size; }
.download-short { display: none; }
@container (width < 620px) {
  .selection-tools .select-label, .selection-tools .download-label { display: none; }
  .selection-tools .download-short { display: inline; }
}
@media (width < 1080px) {
  header .download-label { display: none; }
  header .download-short { display: inline; }
  .import-actions :deep(button) { padding-inline: 10px; }
}
.settings {
  display: flex;
  flex-direction: column;
  width: 304px;
  flex-shrink: 0;
  border-left: 1px solid var(--border);
  background: var(--card);
  font-size: 14px;
}
.settings section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 20px;
  padding-block: 24px;
}
.pixel-pair { display: grid; grid-template-columns: 1fr 20px 1fr; align-items: center; }
#target-kb::-webkit-inner-spin-button { appearance: none; }
.settings h2 { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; }
.settings h2 svg { width: 18px; height: 18px; color: var(--muted-foreground); }
.field { display: grid; gap: 6px; color: var(--muted-foreground); font-size: 13px; line-height: 20px; min-width: 0; }
.field select, .field input[type=number] {
  color: var(--foreground);
  background: var(--background);
  min-width: 0;
  width: 100%;
  height: 36px;
  border-radius: 10px;
  font-size: 14px;
  text-overflow: ellipsis;
}
.field select { padding-right: 8px; }
.field input[role=switch] {
  appearance: none;
  cursor: pointer;
  width: 32px;
  height: 20px;
  border-radius: 10px;
  padding: 2px;
  background: var(--muted-foreground);
  transition: background-color 150ms;
}
.field input[role=switch]:checked { background: var(--primary); }
.field input[role=switch]::before {
  content: '';
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: white;
  transition: transform 150ms;
}
.field input[role=switch]:checked::before { transform: translateX(12px); }
.settings-body { flex: 1; min-height: 0; overflow-y: auto; padding-inline: 20px; }
.settings .compression { border-top: 1px solid var(--border); }
.settings h2, .full-width { grid-column: 1/-1; }
.settings footer { padding: 16px 20px 20px; border-top: 1px solid var(--border); }
@media (height < 680px) {
  .settings section { padding-block: 14px; row-gap: 10px; }
  .settings footer { padding-block: 12px; }
}
</style>
