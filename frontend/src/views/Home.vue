<template>
  <main class="flex min-h-[calc(100dvh-61px)] items-center justify-center px-4 sm:px-6 py-5 text-foreground">
    <div class="flex w-full max-w-3xl flex-col gap-5">
      <header class="text-center">
        <h1 class="text-2xl sm:text-3xl font-semibold tracking-tight">{{ t('home.heading') }}</h1>
        <p class="mt-2 text-sm text-muted-foreground">{{ t('home.subtitle') }}</p>
      </header>

      <div
        class="drop-zone relative flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-4 [@media(min-height:700px)]:py-9 transition-colors"
        :class="dragging
          ? 'is-dragging border-primary bg-primary/10'
          : 'border-primary/35 bg-card hover:border-primary/70 focus-within:border-primary'"
        @dragover.prevent="dragging = true"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <button
          type="button"
          class="flex flex-col items-center rounded-lg after:absolute after:inset-0"
          @click="chooseImages"
        >
          <Images class="drop-icon mb-3 size-12 text-primary" :stroke-width="1.5" aria-hidden="true" />
          <span class="text-xl font-semibold">{{ t('home.drop') }}</span>
          <span class="mt-1 text-sm text-muted-foreground">{{ t('home.dropHint', { shortcut }) }}</span>
        </button>
        <ImageImport
          ref="importer" primary class="relative mt-5 justify-center [&>button]:h-9 [&>button]:px-4"
          @imported="handleSources"
        >
          <template #images><ImagePlus aria-hidden="true" /></template>
          <template #folder><FolderPlus aria-hidden="true" /></template>
        </ImageImport>
        <p class="mt-3 text-xs text-muted-foreground">{{ t('home.formats') }}</p>
      </div>

      <section class="flex flex-wrap items-center justify-center gap-2">
        <h2 class="mr-1 text-sm font-medium text-muted-foreground">{{ t('home.presets') }}</h2>
        <Button v-for="preset in presets" :key="preset.label" variant="outline" size="sm" class="px-2.5" @click="applyPreset(preset)">
          {{ t(preset.label) }}
        </Button>
      </section>

      <section class="flex items-center gap-4 max-sm:flex-wrap rounded-2xl border bg-card px-5 py-4">
        <Video class="size-7 shrink-0 text-primary" :stroke-width="1.6" aria-hidden="true" />
        <div class="flex-1">
          <h2 class="font-semibold">{{ t('home.videoTitle') }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ t('home.videoHint') }}</p>
        </div>
        <Button variant="outline" class="max-sm:w-full" @click="videoInput?.click()">{{ t('home.chooseVideo') }}</Button>
        <input ref="videoInput" type="file" accept="video/*" class="hidden" @change="onVideoChange" />
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { useDropHighlight } from '@/lib/useDropHighlight'
import { FolderPlus, ImagePlus, Images, Video } from '@lucide/vue'
import { useEventListener } from '@vueuse/core'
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
const { dragging, onDragLeave } = useDropHighlight()
const shortcut = /Mac/i.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V'
useEventListener(window, 'paste', onPaste)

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
  if (e.defaultPrevented || document.querySelector('[aria-modal="true"], [role="dialog"]')) return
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

<style scoped>
.drop-icon { transition: translate var(--motion-standard), scale var(--motion-fast); }
.is-dragging .drop-icon { translate: 0 -4px; }
.drop-zone button:active .drop-icon { scale: .94; }
</style>
