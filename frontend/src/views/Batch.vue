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
        <svg xmlns="http://www.w3.org/2000/svg" class="w-16 h-16 mx-auto text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
        <p class="mt-3 text-lg font-semibold text-blue-600 dark:text-blue-400">{{ t('batch.drop') }}</p>
      </div>
    </div>
    <!-- Toolbar -->
    <div class="flex flex-wrap gap-3 items-center justify-between px-4 py-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
      <RouterLink to="/" class="flex items-center gap-1 text-sm text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400">
        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        {{ t('common.back') }}
      </RouterLink>
      <ImageImport ref="importer" :existing="items" :disabled="processing || downloading" @imported="appendSources" />
      <div class="flex items-center gap-2">
        <span class="text-sm text-muted-foreground dark:text-muted-foreground">
          {{ t('batch.count', { count: items.length }) }}<template v-if="selectedIndices.size > 0">{{ t('batch.selected', { count: selectedIndices.size }) }}</template>
        </span>
        <template v-if="selectedIndices.size > 0">
          <Button size="sm" variant="outline" @click="clearSelection" class="text-xs">{{ t('batch.clear') }}</Button>
          <Button size="sm" variant="destructive" @click="deleteSelected" :disabled="processing || downloading" class="text-xs">{{ t('batch.delete') }}</Button>
        </template>
        <template v-if="visibleItems.length > 0">
          <Button size="sm" variant="outline" @click="selectAll" class="text-xs">{{ t('batch.selectAll') }}</Button>
        </template>
      </div>
      <div class="flex items-center gap-2">
        <Button size="sm" variant="default" v-if="selectedIndices.size > 0" @click="downloadSelected" :disabled="!selectedReady || downloading || processing"
          class="text-sm">
          {{ downloading ? t('batch.packing') : t('batch.downloadSelected') }}
        </Button>
        <Button size="sm" variant="default" @click="downloadAll" :disabled="!allReady || downloading || processing"
          class="text-sm">
          {{ downloading ? t('batch.packing') : t('batch.downloadAll') }}
        </Button>
      </div>
    </div>

    <!-- Unified Settings Bar -->
    <div class="px-4 py-3 border-b border-gray-200 dark:border-gray-700 bg-background flex flex-wrap gap-4 items-end">
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.ratio') }}</label>
        <select v-model="batchRatio" class="text-sm">
          <option :value="undefined">{{ t('common.free') }}</option>
          <option :value="1">1:1</option>
          <option :value="4/3">4:3</option>
          <option :value="16/9">16:9</option>
          <option :value="9/16">9:16</option>
        </select>
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.photoSize') }}</label>
        <select
          v-model="selectedSizePresetId"
          @change="applyBatchSizePreset(selectedSizePresetId)"
          class="w-64 text-sm"
        >
          <option value="">{{ t('common.custom') }}</option>
          <option v-for="preset in photoSizePresets" :key="preset.id" :value="preset.id">
            {{ formatPhotoSizeLabel(preset) }}
          </option>
        </select>
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.outputWidth') }}</label>
        <Input v-model="batchWidth" type="number" min="1" class="w-24" />
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.outputHeight') }}</label>
        <Input v-model="batchHeight" type="number" min="1" class="w-24" />
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.targetKB') }}</label>
        <Input v-model="batchMaxKB" type="number" min="0" class="w-24" />
        <p class="mt-1 text-[11px] text-muted-foreground dark:text-muted-foreground">{{ t('batch.sizeHint') }}</p>
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">
          {{ isSizeLimitEnabled ? t('common.qualityLimit') : t('common.quality') }} {{ batchQuality }}%
        </label>
        <QualitySlider v-model="batchQuality" :label="t('common.quality')" :disabled="isSizeLimitEnabled" class="w-28" />
        <p class="mt-1 text-[11px]" :class="isSizeLimitEnabled ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground dark:text-muted-foreground'">
          {{ isSizeLimitEnabled ? t('batch.autoQuality') : t('batch.manualQuality') }}
        </p>
      </div>
      <div>
        <label class="text-xs text-muted-foreground dark:text-muted-foreground block mb-1">{{ t('common.format') }}</label>
        <select v-model="batchFormat" class="text-sm">
          <option value="jpg">JPG</option>
          <option value="png">PNG</option>
          <option value="webp">WebP</option>
          <option value="avif">AVIF</option>
        </select>
      </div>
      <div class="flex items-center gap-2">
        <Button size="sm" variant="default" @click="processAll" :disabled="processing || downloading || !pendingCount" class="text-sm">
          {{ processing ? t('common.processing') : t('batch.process', { count: pendingCount }) }}
        </Button>
      </div>
    </div>

    <div class="flex flex-wrap gap-3 items-center px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm">
      <label>{{ t('batch.view') }}
        <select :value="store.batchView" :aria-label="t('batch.view')" class="ml-2" @change="changeView">
          <option value="flat">{{ t('common.flat') }}</option><option value="folders">{{ t('common.folders') }}</option>
        </select>
      </label>
      <Button size="sm" variant="link" class="text-xs" @click="resetImportPrompt">{{ t('batch.restorePrompt') }}</Button>
      <span class="text-xs text-muted-foreground">{{ t('batch.scope') }}</span>
    </div>
    <p v-if="message" role="status" class="px-4 py-2 text-sm text-amber-700 dark:text-amber-400">{{ t(message) }}</p>
    <div class="flex-1 min-h-0 flex">
      <aside v-if="store.batchView === 'folders'" :aria-label="t('batch.tree')" class="w-52 shrink-0 overflow-auto border-r border-gray-200 dark:border-gray-700 p-2">
        <Button size="sm" class="w-full justify-start text-left text-sm" :variant="activeFolder === null ? 'secondary' : 'ghost'" @click="activeFolder = null">{{ t('batch.allCount', { count: items.length }) }}</Button>
        <Button size="sm" v-if="hasLooseImages" class="w-full justify-start text-left text-sm" :variant="activeFolder === '' ? 'secondary' : 'ghost'" @click="activeFolder = ''">{{ t('common.loose') }}</Button>
        <FolderTree :nodes="folderTree" :selected="activeFolder" @select="activeFolder = $event" />
      </aside>
      <div class="flex-1 min-w-0 overflow-y-auto p-4">
        <p class="text-sm text-muted-foreground mb-3">{{ store.batchView === 'flat' || activeFolder === null ? t('common.allImages') : activeFolder || t('common.loose') }} · {{ t('batch.count', { count: visibleItems.length }) }}</p>
        <p v-if="!visibleItems.length" class="py-12 text-center text-sm text-muted-foreground">{{ items.length ? t('batch.noDirect') : t('batch.empty') }}</p>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          <div
            v-for="{ item, index: i } in visibleItems"
            :key="item.id"
            class="relative rounded-xl overflow-hidden border-2 bg-white dark:bg-gray-800 shadow-xs cursor-pointer transition-all"
            :class="selectedIndices.has(i) ? 'border-blue-500 dark:border-blue-400' : 'border-gray-200 dark:border-gray-700'"
            @click="toggleSelect(i, $event)"
          >
            <div class="aspect-square bg-gray-100 dark:bg-gray-900 flex items-center justify-center overflow-hidden">
              <img :src="item.preview" :alt="item.file.name" loading="lazy" class="object-cover w-full h-full" />
            </div>
            <div class="p-2">
              <p class="text-xs text-muted-foreground dark:text-muted-foreground truncate" :title="item.relativePath">{{ item.file.name }}</p>
              <p class="text-[11px] text-muted-foreground truncate" :title="item.relativePath">{{ parentDirectory(item.relativePath) || t('common.loose') }}</p>
              <div class="flex items-center justify-between mt-1">
                <span class="text-xs" :class="{
                  'text-muted-foreground': item.status === 'pending',
                  'text-blue-500': item.status === 'processing',
                  'text-green-600 dark:text-green-400': item.status === 'done',
                  'text-red-500': item.status === 'error',
                }">
                  <template v-if="item.status === 'pending'">{{ formatSize(item.file.size) }}</template>
                  <template v-else-if="item.status === 'processing'">{{ t('common.processing') }}</template>
                  <template v-else-if="item.status === 'done'">{{ formatSize(item.resultSize!) }} ✓</template>
                  <template v-else>{{ t('common.failed') }}</template>
                </span>
                <Button size="sm" variant="link" v-if="item.status === 'done'" @click.stop="downloadOne(item)" :disabled="processing || downloading" class="text-xs">{{ t('common.download') }}</Button>
                <svg v-if="selectedIndices.has(i)" xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-blue-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
            </div>
          </div>
        </div>
      </div>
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
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import QualitySlider from '@/components/QualitySlider.vue'
import { Input } from '@/components/ui/input'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import JSZip from 'jszip'
import ImageImport from '@/components/ImageImport.vue'
import AppDialog from '@/components/AppDialog.vue'
import FolderTree from '@/components/FolderTree.vue'
import { useImageStore } from '@/stores/imageStore'
import { processImage } from '@/utils/api'
import { formatSize } from '@/utils/format'
import { exportPaths, parentDirectory, readLayout, writePreference, type ImageSource } from '@/utils/batchFiles'
import { buildFolderTree } from '@/utils/folderTree'
import { findPhotoSizePreset, formatPhotoSizeLabel, getPhotoSizeRatio, photoSizePresets } from '@/utils/photoSizes'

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
const batchWidth = ref(0)
const batchHeight = ref(0)
const batchMaxKB = ref(300)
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
const isSizeLimitEnabled = computed(() => batchMaxKB.value > 0)
const pendingCount = computed(() => items.value.filter(item => item.status === 'pending' || item.status === 'error').length)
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
function resetImportPrompt() {
  writePreference('rememberImport', 'false')
  message.value = 'batch.promptRestored'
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
    maxSizeKB: batchMaxKB.value,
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
function applyBatchSizePreset(presetId: string) {
  const preset = findPhotoSizePreset(presetId)
  if (!preset) return
  batchWidth.value = preset.widthPx
  batchHeight.value = preset.heightPx
  batchRatio.value = getPhotoSizeRatio(preset)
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
