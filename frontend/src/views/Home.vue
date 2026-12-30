<template>
  <div class="flex flex-col items-center justify-center min-h-[calc(100vh-61px)] p-6">
    <div class="w-full max-w-2xl">
      <h1 class="text-3xl font-bold text-center mb-2 text-gray-900 dark:text-white">{{ t('home.heading') }}</h1>
      <p class="text-center text-muted-foreground dark:text-muted-foreground mb-8">{{ t('home.subtitle') }}</p>

      <!-- Drop Zone -->
      <div
        class="border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all"
        :class="dragging
          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950'
          : 'border-gray-300 dark:border-gray-600 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-gray-800'"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
        @click="chooseImages"
        @paste.window="onPaste"
      >
        <div class="flex flex-col items-center gap-3 pointer-events-none">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-14 h-14 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          <div>
            <p class="text-lg font-medium text-gray-700 dark:text-gray-300">{{ t('home.drop') }}</p>
            <p class="text-sm text-muted-foreground dark:text-muted-foreground mt-1">{{ t('home.dropHint') }}</p>
            <p class="text-xs text-muted-foreground dark:text-muted-foreground mt-2">{{ t('home.formats') }}</p>
          </div>
        </div>
      </div>
      <ImageImport ref="importer" class="mt-4" @imported="handleSources" />

      <div class="mt-5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p class="text-base font-medium text-gray-800 dark:text-gray-200">{{ t('home.videoTitle') }}</p>
          <p class="text-sm text-muted-foreground dark:text-muted-foreground mt-1">{{ t('home.videoHint') }}</p>
        </div>
        <Button size="sm" variant="default"
          @click="videoInput?.click()"
          class="text-sm"
        >{{ t('home.chooseVideo') }}</Button>
      </div>
      <input ref="videoInput" type="file" accept="video/*" class="hidden" @change="onVideoChange" />

      <!-- 快捷场景 -->
      <div class="mt-8">
        <p class="text-sm font-medium text-muted-foreground dark:text-muted-foreground mb-3 text-center">{{ t('home.presets') }}</p>
        <div class="flex flex-wrap gap-2 justify-center">
          <Button size="sm" variant="outline"
            v-for="preset in presets"
            :key="preset.label"
            @click="applyPreset(preset)"
            class="text-sm"
          >
            {{ t(preset.label) }}
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useImageStore } from '@/features/image/imageStore'
import { useVideoStore } from '@/features/video/videoStore'
import ImageImport from '@/features/image/ImageImport.vue'
import type { ImageSource } from '@/features/image/batchFiles'

const { t } = useI18n()

const router = useRouter()
const store = useImageStore()
const importer = ref<InstanceType<typeof ImageImport>>()
const videoInput = ref<HTMLInputElement>()
const dragging = ref(false)

const presets = [
  { label: 'home.idPhoto', ratio: 1, maxSizeKB: 200, format: 'jpg' },
  { label: 'home.avatar', ratio: 1, maxSizeKB: 300, format: 'jpg' },
  { label: 'home.product', ratio: 1, maxSizeKB: 500, format: 'jpg' },
  { label: 'home.banner', ratio: 16 / 9, maxSizeKB: 500, format: 'jpg' },
  { label: 'home.cover', ratio: 9 / 16, maxSizeKB: 500, format: 'jpg' },
]

function chooseImages() {
  importer.value?.chooseImages()
}

function onDrop(e: DragEvent) {
  dragging.value = false
  importer.value?.onDrop(e)
}

function onPaste(e: ClipboardEvent) {
  const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'))
  if (files.length) importer.value?.importFiles(files)
}

function onVideoChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const video = useVideoStore()
  void video.loadFile(file)
  router.push('/video')
}

function handleSources(sources: ImageSource[], hasFolders: boolean) {
  if (!sources.length) return
  if (sources.length === 1 && !hasFolders) {
    store.setSingleFile(sources[0]!.file)
    router.push('/editor')
  } else {
    store.setBatchSources(sources)
    router.push('/batch')
  }
}

function applyPreset(preset: typeof presets[0]) {
  store.setPreset(preset)
  chooseImages()
}
</script>
