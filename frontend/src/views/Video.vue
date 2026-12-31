<template>
  <div class="relative flex h-[calc(100dvh-61px)] flex-col" @dragover.prevent="dragging = !video.busy" @dragleave="onDragLeave" @drop.prevent="onDrop">
    <input ref="fileInput" type="file" accept="video/*" class="hidden" @change="onChoose" />
    <Transition name="fade">
      <div v-if="dragging" class="absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-primary bg-primary/10 pointer-events-none">
        <div class="reveal text-center"><Play class="mx-auto size-12 text-primary" fill="currentColor" aria-hidden="true" /><p class="mt-4 font-medium">{{ t(video.input ? 'video.dropReplace' : 'video.dropLoad') }}</p></div>
      </div>
    </Transition>
    <template v-if="video.input || video.loading">
      <header class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3 bg-card">
        <div class="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="icon-sm" as-child><RouterLink to="/" :aria-label="t('common.back')"><ChevronLeft aria-hidden="true" /></RouterLink></Button>
          <div class="min-w-0"><p class="max-w-[35vw] truncate text-sm font-medium">{{ video.pendingFile?.name || video.input?.info.name }}</p><p class="text-xs text-muted-foreground">{{ t('videoPlus.localOnly') }}</p></div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" :disabled="video.busy" @click="fileInput?.click()">{{ t('videoPlus.replace') }}</Button>
          <Button v-if="video.saved && desktopSave" variant="ghost" size="sm" :disabled="video.busy" @click="video.reveal">{{ t('videoPlus.reveal') }}</Button>
          <Button size="sm" :disabled="!video.resultJob || video.busy" @click="video.save">
            <LoaderCircle v-if="video.saving" class="animate-spin" aria-hidden="true" /><Download v-else aria-hidden="true" />
            {{ t('videoPlus.save') }}
          </Button>
        </div>
      </header>
      <div class="video-workspace swap flex flex-1 min-h-0 overflow-hidden">
        <main class="flex flex-1 min-w-0 flex-col gap-4 overflow-y-auto bg-muted/25 p-5">
          <div class="preview relative flex min-h-48 flex-1 items-center justify-center rounded-2xl border bg-card overflow-hidden">
            <video v-if="video.previewURL && !video.previewFailed && !video.loading" :key="video.previewURL" :src="video.previewURL" controls preload="metadata" class="swap max-h-full w-full bg-black" @error="video.previewFailed = true" />
            <div v-else :key="String(video.loading)" class="swap px-5 py-3 text-center">
              <div class="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-primary/10 bg-linear-to-b from-primary/10 to-primary/5 text-primary dark:from-primary/20 dark:to-primary/10"><LoaderCircle v-if="video.loading" class="size-8 animate-spin" aria-hidden="true" /><Play v-else class="ml-1 size-9" fill="currentColor" :stroke-width="1.5" aria-hidden="true" /></div>
              <p class="text-sm font-medium">{{ t(video.loading ? 'videoPlus.reading' : 'videoPlus.noPreview') }}</p>
              <p class="mt-2 max-w-md text-xs text-muted-foreground leading-relaxed">{{ t(video.loading ? 'videoPlus.readingHint' : 'videoPlus.noPreviewHint') }}</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" :class="video.preview === 'original' ? 'border-primary text-primary' : ''" :disabled="video.loading" @click="video.preview = 'original'">{{ t('video.originalPreview') }}</Button>
            <Button variant="outline" size="sm" :class="video.preview === 'processed' ? 'border-primary text-primary' : ''" :disabled="!video.resultJob || video.loading" @click="video.preview = 'processed'">{{ t('video.processedPreview') }}</Button>
            <span v-if="video.resultJob" class="swap ml-auto text-xs tabular-nums text-muted-foreground">{{ video.resultJob.params.format.toUpperCase() }} · {{ formatVideoSize(video.resultJob.result!.info.size) }}</span>
          </div>
          <section v-if="video.processing || video.loading || video.saving || video.activeJob?.state === 'cancelled'" aria-live="polite" class="reveal rounded-2xl border bg-card p-4">
            <div class="flex items-center justify-between gap-3 text-sm"><p class="swap font-medium" :key="taskLabel">{{ taskLabel }}</p><span v-if="video.processing && video.activeJob" class="tabular-nums">{{ Math.floor(video.activeJob.progress) }}%</span></div>
            <ProgressBar v-if="video.processing && video.activeJob" class="mt-3"
              :label="t('videoPlus.progress')" :value="video.activeJob.progress" />
            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span v-if="video.activeJob">{{ t('videoPlus.elapsed', { time: formatDuration(video.activeJob.elapsed) }) }}<template v-if="video.activeJob.params.mode === 'size'"> · {{ t('videoPlus.attempt', { count: video.activeJob.attempt || 1 }) }}</template></span><Button v-if="video.busy" variant="ghost" size="sm" :disabled="video.activeJob?.state === 'cancelling'" @click="video.cancel">{{ t('common.cancel') }}</Button></div>
          </section>
          <p v-if="video.error" role="alert" class="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{{ errorLabel }}</p>
          <section v-if="video.resultJob?.result" class="reveal rounded-2xl border bg-card p-4">
            <div class="flex flex-wrap items-start justify-between gap-3"><div><p class="text-xs text-muted-foreground">{{ t('videoPlus.result') }}</p><p class="mt-1 font-semibold tabular-nums">{{ formatVideoSize(video.input!.info.size) }} <span class="mx-1 text-muted-foreground">→</span> {{ formatVideoSize(video.resultJob.result.info.size) }}</p></div><span :class="savings >= 0 ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'" class="text-sm font-medium">{{ t(savings >= 0 ? 'videoPlus.reduced' : 'videoPlus.increased', { percent: Math.abs(savings).toFixed(1) }) }}</span></div>
            <p class="mt-2 text-xs text-muted-foreground">{{ video.resultJob.result.info.width }} × {{ video.resultJob.result.info.height }} · {{ displayFPS(video.resultJob.result.info.fps) }} fps · {{ video.resultJob.result.info.videoCodec }} · {{ formatDuration(video.resultJob.result.info.duration) }}</p>
            <p v-if="video.resultJob.params.mode === 'size'" class="mt-3 text-sm" :class="video.resultJob.result.metTarget ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'">{{ t(video.resultJob.result.metTarget ? 'videoPlus.metTarget' : 'videoPlus.missedTarget', { target: formatVideoSize(video.resultJob.result.targetBytes), actual: formatVideoSize(video.resultJob.result.info.size) }) }}</p>
            <p v-if="video.resultJob.params.mode === 'size' && !video.resultJob.result.metTarget" class="mt-1 text-xs text-muted-foreground">{{ t('videoPlus.missedHint') }}</p>
            <p v-if="video.dirty" class="reveal mt-3 text-xs text-amber-600 dark:text-amber-400">{{ t('videoPlus.dirty') }}</p>
          </section>
        </main>
        <aside class="w-[340px] shrink-0 overflow-y-auto border-l bg-card">
          <div class="p-5 space-y-6">
            <section v-if="video.input"><h2 class="text-sm font-semibold">{{ t('video.info') }}</h2><div class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-muted-foreground"><span>{{ video.input.info.width }} × {{ video.input.info.height }}</span><span>{{ displayFPS(video.input.info.fps) }} fps</span><span>{{ formatDuration(video.input.info.duration) }}</span><span>{{ formatVideoSize(video.input.info.size) }}</span><span>{{ video.input.info.videoCodec.toUpperCase() }}</span><span>{{ video.input.info.videoBitrate ? `${(video.input.info.videoBitrate / 1e6).toFixed(2)} Mbps` : t('common.unknown') }}</span><span>{{ t('videoPlus.audioTracks', { count: video.input.info.audio.length }) }}</span><span>{{ video.input.info.hdr ? video.input.info.hdr.toUpperCase() : 'SDR' }}</span></div><p v-if="video.input.info.hdr === 'pq' || video.input.info.hdr === 'hlg'" class="mt-3 text-xs text-muted-foreground leading-relaxed">{{ t('videoPlus.hdrHint') }}</p><p v-if="unsupportedHDR" role="alert" class="mt-3 text-xs text-destructive">{{ t('videoErrors.unsupportedHDR') }}</p></section>
            <fieldset :disabled="video.busy || !video.input" class="space-y-6 disabled:opacity-70">
              <section><label for="video-mode" class="block text-sm font-semibold mb-3">{{ t('videoPlus.mode') }}</label><select id="video-mode" v-model="video.settings.mode" class="w-full text-sm"><SelectValue /><option value="quality">{{ t('videoPlus.qualityMode') }}</option><option value="size">{{ t('videoPlus.sizeMode') }}</option><option value="bitrate">{{ t('videoPlus.bitrateMode') }}</option></select>
                <div v-if="video.settings.mode === 'quality'" class="swap mt-4"><div class="flex gap-2"><Button v-for="preset in qualityPresets" :key="preset.value" variant="outline" size="sm" class="flex-1 min-w-0 px-2 text-xs" :class="video.settings.quality === preset.value ? 'border-primary text-primary' : ''" @click="video.settings.quality = preset.value">{{ t(preset.label) }}</Button></div><label class="mt-4 block tabular-nums text-xs text-muted-foreground">{{ t('common.quality') }} {{ video.settings.quality }}</label><QualitySlider v-model="video.settings.quality" :label="t('common.quality')" :disabled="video.busy" /><p class="mt-2 text-xs text-muted-foreground leading-relaxed">{{ t('videoPlus.qualityHint') }}</p></div>
                <div v-else-if="video.settings.mode === 'size'" class="swap mt-4"><label for="video-target" class="block text-xs text-muted-foreground mb-2">{{ t('videoPlus.targetMB') }}</label><Input id="video-target" v-model="video.settings.maxSizeMB" type="number" min="0.001" max="10000" step="0.1" /><p class="mt-2 text-xs text-muted-foreground">{{ t('videoPlus.availableBitrate', { rate: Math.round(video.estimatedVideoKbps) }) }}</p><p class="mt-2 text-xs text-muted-foreground leading-relaxed">{{ t('videoPlus.targetHint') }}</p></div>
                <div v-else class="swap mt-4"><label for="video-bitrate" class="block text-xs text-muted-foreground mb-2">{{ t('videoPlus.videoBitrate') }}</label><Input id="video-bitrate" v-model="video.settings.bitrateMbps" type="number" min="0.1" max="100" step="0.1" /><p class="mt-2 text-xs text-muted-foreground">{{ t('videoPlus.estimated', { size: formatVideoSize(video.estimatedBytes) }) }}</p><p class="mt-2 text-xs text-muted-foreground leading-relaxed">{{ t('videoPlus.bitrateHint') }}</p></div>
              </section>
              <section><label for="video-resolution" class="block text-sm font-semibold mb-3">{{ t('videoPlus.resolution') }}</label><select id="video-resolution" :value="video.resolution" class="w-full text-sm" @change="video.applyResolution(($event.target as HTMLSelectElement).value)"><SelectValue /><option value="original">{{ t('videoPlus.originalSize') }}</option><option v-for="size in [2160, 1440, 1080, 720, 480]" :key="size" :value="String(size)">{{ size }}p</option><option value="custom">{{ t('common.custom') }}</option></select><div v-if="video.resolution === 'custom'" class="reveal mt-3 flex gap-3"><label class="min-w-0 text-xs text-muted-foreground">{{ t('common.width') }}<Input v-model="video.settings.width" type="number" min="2" :max="video.input?.info.width" class="mt-1" @change="video.customDimension('width')" /></label><label class="min-w-0 text-xs text-muted-foreground">{{ t('common.height') }}<Input v-model="video.settings.height" type="number" min="2" :max="video.input?.info.height" class="mt-1" @change="video.customDimension('height')" /></label></div><p class="mt-2 text-xs text-muted-foreground">{{ t('videoPlus.resizeHint') }}<template v-if="video.settings.width"> · {{ video.outputDimensions.width }} × {{ video.outputDimensions.height }}</template></p>
                <label for="video-fps" class="block text-xs text-muted-foreground mt-4 mb-2">{{ t('videoPlus.frameRate') }}</label><select id="video-fps" :key="video.input?.info.fps" v-model="video.settings.fps" class="w-full text-sm"><SelectValue /><option :value="0">{{ t('videoPlus.originalFPS') }}<template v-if="video.input"> ({{ displayFPS(video.input.info.fps) }} fps)</template></option><option v-for="fps in video.fpsOptions" :key="fps" :value="fps">{{ fps }} fps</option></select>
              </section>
              <section><label for="video-audio" class="block text-sm font-semibold mb-3">{{ t('videoPlus.audio') }}</label><p v-if="!video.input?.info.audio.length" class="text-xs text-muted-foreground">{{ t('videoPlus.noAudio') }}</p><template v-else><select id="video-audio" v-model="video.settings.mute" class="w-full text-sm"><SelectValue /><option :value="false">{{ t('videoPlus.keepAudio') }}</option><option :value="true">{{ t('videoPlus.mute') }}</option></select><div v-if="!video.settings.mute && video.input.info.audio.length > 1" class="reveal mt-3"><label for="video-track" class="text-xs text-muted-foreground">{{ t('videoPlus.audioTrack') }}</label><select id="video-track" v-model="video.settings.audioTrack" class="mt-2 w-full text-sm"><SelectValue /><option v-for="(track, index) in video.input.info.audio" :key="track.index" :value="track.index">{{ index + 1 }} · {{ track.language || t('common.unknown') }} · {{ track.codec.toUpperCase() }}<template v-if="track.title"> · {{ track.title }}</template></option></select></div><details v-if="!video.settings.mute" class="mt-3 text-xs"><summary class="cursor-pointer text-muted-foreground">{{ t('videoPlus.audioAdvanced') }}</summary><label for="video-audio-rate" class="mt-3 block text-muted-foreground">{{ t('videoPlus.audioBitrate') }}</label><select id="video-audio-rate" v-model="video.settings.audioBitrateK" class="mt-2 w-full"><SelectValue /><option :value="0">{{ t('videoPlus.automatic') }}</option><option v-for="rate in [64,96,128,192]" :key="rate" :value="rate">{{ rate }} kbps</option></select><p class="mt-2 text-muted-foreground">{{ t('videoPlus.audioEffective', { rate: video.audioKbps }) }}</p></details></template><p v-if="video.input && (video.input.info.audio.length > 1 || video.input.info.subtitleCount || video.input.info.extraVideoCount)" class="mt-3 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">{{ t('videoPlus.tracksHint', { audio: video.input.info.audio.length, subtitles: video.input.info.subtitleCount }) }}</p></section>
              <section class="grid grid-cols-2 gap-3"><div><label for="video-format" class="block text-xs text-muted-foreground mb-2">{{ t('common.outputFormat') }}</label><select id="video-format" v-model="video.settings.format" class="w-full text-sm"><SelectValue /><option value="mp4">MP4</option><option value="mov">MOV</option><option value="webm">WebM</option></select></div><div><label for="video-speed" class="block text-xs text-muted-foreground mb-2">{{ t('videoPlus.speed') }}</label><select id="video-speed" v-model="video.settings.speed" class="w-full text-sm"><SelectValue /><option value="fast">{{ t('videoPlus.fast') }}</option><option value="standard">{{ t('videoPlus.standard') }}</option><option value="slow">{{ t('videoPlus.slow') }}</option></select></div><p :key="video.settings.format" class="swap col-span-2 text-xs text-muted-foreground">{{ video.settings.format === 'webm' ? 'VP9 + Opus' : 'H.264 + AAC' }}</p></section>
              <Button class="w-full" :disabled="unsupportedHDR || video.busy || !video.input || !validSettings" @click="video.process"><LoaderCircle v-if="video.processing" class="size-4 animate-spin" aria-hidden="true" />{{ t(video.processing ? 'video.processing' : 'video.process') }}</Button>
              <Button variant="ghost" size="sm" class="w-full" @click="video.reset">{{ t('videoPlus.reset') }}</Button>
            </fieldset>
          </div>
        </aside>
      </div>
    </template>
    <div v-else class="swap flex flex-1 items-center justify-center p-6"><div class="max-w-lg text-center"><div aria-hidden="true" class="mx-auto mb-6 flex size-20 items-center justify-center rounded-3xl border border-primary/10 bg-linear-to-b from-primary/10 to-primary/5 text-primary shadow-xs dark:border-primary/20 dark:from-primary/20 dark:to-primary/10"><Play class="ml-1 size-9" :stroke-width="1.5" fill="currentColor" /></div><p class="text-lg font-medium">{{ t('video.empty') }}</p><p class="mt-2 text-sm text-muted-foreground">{{ t('video.emptyHint') }}</p><p class="mt-2 text-xs text-muted-foreground">{{ t('videoPlus.limit') }}</p><p v-if="video.error" role="alert" class="mt-4 text-sm text-destructive">{{ errorLabel }}</p><div class="mt-5 flex flex-wrap justify-center gap-3"><Button @click="fileInput?.click()">{{ t('home.chooseVideo') }}</Button><Button variant="outline" as-child><RouterLink to="/">{{ t('video.home') }}</RouterLink></Button></div></div></div>
  </div>
</template>
<script setup lang="ts">
import { useDropHighlight } from '@/lib/useDropHighlight'
import ProgressBar from '@/components/ProgressBar.vue'
import { SelectValue } from '@/components/SelectValue'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, Download, LoaderCircle, Play } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import QualitySlider from '@/components/QualitySlider.vue'
import { useVideoStore } from '@/features/video/videoStore'
import { formatDuration, formatVideoSize } from '@/features/video/videoApi'
const { t, te } = useI18n()
const video = useVideoStore()
const fileInput = ref<HTMLInputElement>()
const { dragging, onDragLeave } = useDropHighlight()
const desktopSave = !!window.electronAPI?.saveVideoResult
const qualityPresets = [{ value: 45, label: 'videoPlus.smaller' }, { value: 72, label: 'videoPlus.balanced' }, { value: 90, label: 'videoPlus.clearer' }]
const unsupportedHDR = computed(() => !!video.input?.info.hdr && !['pq','hlg'].includes(video.input.info.hdr))
const savings = computed(() => video.resultJob?.result && video.input ? (1 - video.resultJob.result.info.size / video.input.info.size) * 100 : 0)
const errorLabel = computed(() => t(te(`videoErrors.${video.error}`) ? `videoErrors.${video.error}` : 'videoErrors.processingFailed'))
const taskLabel = computed(() => {
  if (video.loading) return t('videoPlus.reading')
  if (video.saving) return t('videoPlus.saving')
  if (video.activeJob?.state === 'cancelling') return t('videoStages.cancelling')
  const stage = video.activeJob?.stage ?? 'preparing'
  return t(te(`videoStages.${stage}`) ? `videoStages.${stage}` : 'videoStages.preparing')
})
const validSettings = computed(() => {
  const p = video.settings
  if (!Number.isFinite(p.quality) || p.quality < 1 || p.quality > 100) return false
  if (p.mode === 'size' && (!Number.isFinite(p.maxSizeMB) || p.maxSizeMB < 0.001 || p.maxSizeMB > 10000)) return false
  if (p.mode === 'bitrate' && (!Number.isFinite(p.bitrateMbps) || p.bitrateMbps < 0.1 || p.bitrateMbps > 100)) return false
  return video.resolution !== 'custom' || p.width >= 2 && p.height >= 2
})
function displayFPS(fps: number) { return Number(fps.toFixed(3)).toString() }
function onChoose(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ''; if (file) void video.loadFile(file) }
function onDrop(event: DragEvent) { dragging.value = false; const file = Array.from(event.dataTransfer?.files ?? [])[0]; if (file) void video.loadFile(file) }
</script>

<style scoped>
/* Keep the preview and comparison controls still as job feedback changes. */
@media (width >= 800px) {
  .preview { flex: none; height: max(210px, 100dvh - 350px); }
}
@media (width < 800px) {
  .video-workspace { flex-direction: column; overflow-y: auto; }
  .video-workspace main { flex: none; overflow: visible; padding: 12px; }
  .video-workspace .preview { flex: none; height: clamp(220px, 40dvh, 360px); }
  .video-workspace aside { width: 100%; overflow: visible; border-left: 0; border-top: 1px solid var(--border); }
}
</style>
