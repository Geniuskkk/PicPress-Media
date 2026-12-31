<template>
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <Button size="sm" :variant="primary ? 'default' : 'outline'" :disabled="busy || disabled" @click="fileInput?.click()"><slot name="images" />{{ t('imports.images') }}</Button>
    <Button size="sm" variant="outline" :disabled="busy || disabled" @click="folderInput?.click()"><slot name="folder" />{{ t('imports.folder') }}</Button>
    <input ref="fileInput" type="file" accept="image/*" multiple class="hidden" @change="onFiles" />
    <input ref="folderInput" type="file" webkitdirectory multiple class="hidden" @change="onFiles" />
    <p v-if="summary" role="status" class="swap text-xs text-muted-foreground" :class="{ 'sr-only': quietSuccess && cleanImport }">{{ summary }}</p>
    <AppDialog :open="busy && (phase !== 'scan' || showScan)" :title="displayPhase === 'scan' ? t('imports.scanning') : displayPhase === 'empty' ? t('imports.empty') : t('imports.confirm')" @close="cancel">
      <p v-if="displayPhase === 'scan'" role="status" class="tabular-nums text-sm">{{ t('imports.found', { count: found }) }}</p>
      <template v-else>
        <p class="swap text-sm mb-3">{{ t('imports.summary', { count: review.count, skipped: review.skipped, images: t('common.images', { count: review.count }), files: t('common.otherFiles', { count: review.skipped }) }) }}</p>
        <template v-if="review.unreadable.length">
          <p class="text-sm text-amber-600 dark:text-amber-400">{{ t('imports.unreadable', { count: review.unreadable.length }) }}</p>
          <ul class="max-h-28 overflow-auto text-xs mt-2"><li v-for="path in review.unreadable" :key="path">{{ path }}</li></ul>
        </template>
        <fieldset v-if="showLayout && displayPhase !== 'empty'" class="mt-4 space-y-3">
          <legend class="text-sm font-medium mb-2">{{ t('imports.layout') }}</legend>
          <label class="flex gap-2"><input v-model="layout" type="radio" value="flat" name="import-layout" />{{ t('common.flat') }}</label>
          <label class="flex gap-2"><input v-model="layout" type="radio" value="folders" name="import-layout" />{{ t('common.folders') }}</label>
          <p class="text-xs text-muted-foreground">{{ t('imports.layoutHint') }}</p>
          <label class="flex gap-2 text-sm"><input v-model="remember" type="checkbox" />{{ t('imports.remember') }}</label>
        </fieldset>
      </template>
      <template #footer>
        <Button size="sm" variant="outline" @click="cancel">{{ displayPhase === 'empty' ? t('common.close') : t('common.cancel') }}</Button>
        <Button size="sm" variant="default" v-if="displayPhase === 'review'" @click="commit">{{ t('imports.confirm') }}</Button>
      </template>
    </AppDialog>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppDialog from '@/components/AppDialog.vue'
import { useImageStore } from './imageStore'
import { readPreference, writePreference } from './batchPreferences'
import { allocateRoots, captureDrop, scanImages, type BatchLayout, type ImageSource, type ImportInput, type ImportResult } from './batchFiles'

const { t } = useI18n()
const props = withDefaults(defineProps<{ existing?: ImageSource[]; disabled?: boolean; primary?: boolean; quietSuccess?: boolean }>(), { existing: () => [] })
const emit = defineEmits<{ imported: [sources: ImageSource[], hasFolders: boolean] }>()
const store = useImageStore()
const fileInput = ref<HTMLInputElement>()
const folderInput = ref<HTMLInputElement>()
const phase = ref<'idle' | 'scan' | 'review' | 'empty'>('idle')
const busy = computed(() => phase.value !== 'idle')
// Most local selections finish before a dialog would be useful. Only slow
// scans need a progress window. Review and empty states open immediately.
const showScan = ref(false)
watch(phase, (value, _, onCleanup) => {
  showScan.value = false
  if (value !== 'scan') return
  const timer = setTimeout(() => { showScan.value = true }, 120)
  onCleanup(() => clearTimeout(timer))
})
const found = ref(0)
const pending = ref<ImportResult>()
// Keep the final text in place while the dialog fades, without holding files.
const displayPhase = computed<'scan' | 'review' | 'empty'>(previous =>
  phase.value === 'idle' ? previous ?? 'scan' : phase.value)
const review = computed<{ count: number; skipped: number; unreadable: string[] }>(previous => {
  const result = pending.value
  if (!result) return previous ?? { count: 0, skipped: 0, unreadable: [] }
  return { count: result.sources.length, skipped: result.skipped, unreadable: result.unreadable }
})
const cleanImport = computed(() => {
  const notice = store.importSummary
  return notice && !('error' in notice) && !notice.skipped && !notice.unreadable
})
const summary = computed(() => {
  const notice = store.importSummary
  if (!notice) return ''
  if ('error' in notice) return t('imports.error')
  return t('imports.imported', { count: notice.count, skipped: notice.skipped, images: t('common.images', { count: notice.count }), files: t('common.otherFiles', { count: notice.skipped }) }) +
    (notice.unreadable ? t('imports.unreadableCount', { count: notice.unreadable }) : '')
})
const layout = ref<BatchLayout>('flat')
const remember = ref(false)
const showLayout = ref(false)
let controller: AbortController | undefined
function cancel() {
  controller?.abort()
  controller = undefined
  pending.value = undefined
  phase.value = 'idle'
}
onBeforeUnmount(cancel)
function commit() {
  const result = pending.value
  if (!result?.sources.length) return
  if (showLayout.value) {
    store.setBatchView(layout.value)
    writePreference('rememberImport', String(remember.value))
  }
  const sources = allocateRoots(result.sources, props.existing)
  store.importSummary = { count: sources.length, skipped: result.skipped, unreadable: result.unreadable.length }
  phase.value = 'idle'
  pending.value = undefined
  controller = undefined
  emit('imported', sources, result.hasFolders)
}
async function start(inputs: ImportInput[]) {
  if (props.disabled || busy.value || !inputs.length) return
  const run = new AbortController()
  controller = run
  found.value = 0
  phase.value = 'scan'
  try {
    const result = await scanImages(inputs, run.signal, count => { found.value = count })
    run.signal.throwIfAborted()
    pending.value = result
    showLayout.value = result.hasFolders && readPreference('rememberImport', 'false') !== 'true'
    layout.value = store.batchView
    remember.value = false
    if (!result.sources.length) phase.value = 'empty'
    else if (showLayout.value || result.unreadable.length) phase.value = 'review'
    else commit()
  } catch {
    if (!run.signal.aborted) {
      store.importSummary = { error: true }
      cancel()
    }
  }
}
function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const inputs = Array.from(input.files ?? [], file => ({ file }))
  input.value = ''
  if (!inputs.length && input.hasAttribute('webkitdirectory') && !busy.value) {
    pending.value = { sources: [], hasFolders: true, skipped: 0, unreadable: [] }
    phase.value = 'empty'
    return
  }
  void start(inputs)
}
function onDrop(event: DragEvent) { void start(captureDrop(event.dataTransfer)) }
function importFiles(files: File[]) { void start(files.map(file => ({ file }))) }
function chooseImages() { if (!props.disabled && !busy.value) fileInput.value?.click() }
defineExpose({ onDrop, importFiles, chooseImages })
</script>
