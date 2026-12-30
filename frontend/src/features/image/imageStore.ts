import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { readLayout, writePreference } from './batchPreferences'
import type { BatchLayout, ImageSource } from './batchFiles'

interface Preset {
  ratio?: number
  maxSizeKB: number
  format: string
  label?: string
}

export const useImageStore = defineStore('image', () => {
  const currentFile = ref<File | null>(null)
  const currentVideoFile = ref<File | null>(null)
  const batchSources = ref<ImageSource[]>([])
  const batchFiles = computed(() => batchSources.value.map(source => source.file))
  const batchView = ref<BatchLayout>(readLayout('view', 'flat'))
  const preset = ref<Preset | null>(null)
  const importSummary = ref<{ count: number; skipped: number; unreadable: number } | { error: true } | null>(null)

  function setSingleFile(file: File) {
    currentFile.value = file
    currentVideoFile.value = null
    batchSources.value = []
  }

  function setVideoFile(file: File) {
    currentVideoFile.value = file
    currentFile.value = null
    batchSources.value = []
  }

  function setBatchFiles(files: File[]) {
    setBatchSources(files.map(file => ({ id: crypto.randomUUID(), file, relativePath: file.name })))
  }

  function setBatchSources(sources: ImageSource[]) {
    batchSources.value = sources
    currentFile.value = null
    currentVideoFile.value = null
  }

  function setBatchView(layout: BatchLayout) {
    batchView.value = layout
    writePreference('view', layout)
  }

  function setPreset(p: Preset) {
    preset.value = p
  }

  function clear() {
    currentFile.value = null
    currentVideoFile.value = null
    batchSources.value = []
    preset.value = null
    importSummary.value = null
  }

  return { importSummary, batchSources, batchView, setBatchSources, setBatchView, currentFile, currentVideoFile, batchFiles, preset, setSingleFile, setVideoFile, setBatchFiles, setPreset, clear }
})
