import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { cancelVideoJob, MAX_VIDEO_BYTES, readVideoJob, registerVideo, releaseVideoInput, releaseVideoJob, saveVideoInBrowser, startVideoJob, videoErrorCode, videoMediaURL, type VideoInput, type VideoJob, type VideoParams } from './videoApi'

export function defaultVideoSettings(): VideoParams {
  return { mode: 'quality', format: 'mp4', quality: 72, maxSizeMB: 20, bitrateMbps: 2, width: 0, height: 0, fps: 0, speed: 'standard', mute: false, audioBitrateK: 0, audioTrack: -1 }
}
function storedSettings(): VideoParams {
  const defaults = defaultVideoSettings()
  try {
    const value = JSON.parse(localStorage.getItem('video.settings') ?? '{}') as Partial<VideoParams>
    if (value.mode === 'quality' || value.mode === 'size' || value.mode === 'bitrate') defaults.mode = value.mode
    if (value.format === 'mp4' || value.format === 'mov' || value.format === 'webm') defaults.format = value.format
    if (value.speed === 'fast' || value.speed === 'standard' || value.speed === 'slow') defaults.speed = value.speed
    for (const key of ['quality', 'maxSizeMB', 'bitrateMbps', 'audioBitrateK'] as const) if (typeof value[key] === 'number' && Number.isFinite(value[key])) defaults[key] = value[key]!
    if (typeof value.mute === 'boolean') defaults.mute = value.mute
    if (defaults.quality < 1 || defaults.quality > 100) defaults.quality = 72
    if (defaults.maxSizeMB < 0.001 || defaults.maxSizeMB > 10000) defaults.maxSizeMB = 20
    if (defaults.bitrateMbps < 0.1 || defaults.bitrateMbps > 100) defaults.bitrateMbps = 2
    if (![0, 64, 96, 128, 192].includes(defaults.audioBitrateK)) defaults.audioBitrateK = 0
  } catch { /* Defaults also work without persistent storage. */ }
  return defaults
}
export const useVideoStore = defineStore('video', () => {
  const file = shallowRef<File | null>(null)
  const pendingFile = shallowRef<File | null>(null)
  const input = ref<VideoInput | null>(null)
  const settings = ref<VideoParams>(storedSettings())
  const resolution = ref('original')
  const loading = ref(false)
  const saving = ref(false)
  const starting = ref(false)
  const activeJob = ref<VideoJob | null>(null)
  const resultJob = ref<VideoJob | null>(null)
  const error = ref('')
  const saved = ref(false)
  const preview = ref<'original' | 'processed'>('original')
  const previewFailed = ref(false)
  const processing = computed(() => starting.value || activeJob.value?.state === 'running' || activeJob.value?.state === 'cancelling')
  const busy = computed(() => loading.value || processing.value || saving.value)
  const previewURL = computed(() => videoMediaURL(preview.value === 'processed' ? resultJob.value?.result?.previewUrl ?? '' : input.value?.previewUrl ?? ''))
  const dirty = computed(() => !!resultJob.value && JSON.stringify(settings.value) !== JSON.stringify(resultJob.value.params))
  const fpsOptions = computed(() => [24, 25, 30, 50, 60].filter(fps => input.value && fps <= input.value.info.fps + 0.001))
  const audioKbps = computed(() => {
    if (settings.value.mute || !input.value?.info.audio.length) return 0
    if (settings.value.audioBitrateK) return settings.value.audioBitrateK
    const budget = settings.value.maxSizeMB * 8000 / (input.value?.info.duration || 1)
    return settings.value.mode === 'size' && budget < 512 ? budget < 256 ? 64 : 96 : 128
  })
  const estimatedBytes = computed(() => input.value ? (settings.value.bitrateMbps * 1e6 + audioKbps.value * 1000) * input.value.info.duration / 8 : 0)
  const estimatedVideoKbps = computed(() => Math.max(1, settings.value.maxSizeMB * 8000 * 0.96 / (input.value?.info.duration || 1) - audioKbps.value))
  const outputDimensions = computed(() => {
    const info = input.value?.info
    if (!info) return { width: 0, height: 0 }
    const scale = settings.value.width > 0 ? Math.min(1, settings.value.width / info.width, settings.value.height / info.height) : 1
    return { width: Math.max(2, Math.floor(info.width * scale / 2) * 2), height: Math.max(2, Math.floor(info.height * scale / 2) * 2) }
  })
  const selectedAudio = computed(() => input.value?.info.audio.find(track => track.index === settings.value.audioTrack))
  let importController: AbortController | null = null
  let importID = ''
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  watch(settings, value => {
    try { const { width: _width, height: _height, fps: _fps, audioTrack: _audioTrack, ...persisted } = value; localStorage.setItem('video.settings', JSON.stringify(persisted)) } catch { /* In-memory settings still work. */ }
  }, { deep: true })
  watch(busy, value => window.electronAPI?.setVideoBusy?.(value), { immediate: true })
  watch(previewURL, () => { previewFailed.value = false })

  async function loadFile(next: File) {
    if (busy.value) { error.value = 'busy'; return }
    if (next.size > MAX_VIDEO_BYTES) { error.value = 'fileTooLarge'; return }
    if (!next.size) { error.value = 'invalidVideo'; return }
    cancelImport()
    const version = ++generation
    const controller = new AbortController(); importController = controller
    const requestID = crypto.randomUUID(); importID = requestID
    loading.value = true; pendingFile.value = next; error.value = ''
    try {
      const registered = await registerVideo(next, controller.signal, requestID)
      if (version !== generation || controller.signal.aborted) { await releaseVideoInput(registered.id).catch(() => {}); return }
      const oldInput = input.value
      const oldJobs = new Set([activeJob.value?.id, resultJob.value?.id].filter((id): id is string => !!id))
      file.value = next; input.value = registered; resultJob.value = null; activeJob.value = null
      saved.value = false; preview.value = 'original'; previewFailed.value = false
      resolution.value = 'original'; settings.value.width = 0; settings.value.height = 0; settings.value.fps = 0
      settings.value.audioTrack = (registered.info.audio.find(track => track.default) ?? registered.info.audio[0])?.index ?? -1
      for (const id of oldJobs) await releaseVideoJob(id).catch(() => {})
      if (oldInput) await releaseVideoInput(oldInput.id).catch(() => {})
    } catch (err) { if (!controller.signal.aborted && version === generation) error.value = videoErrorCode(err) }
    finally { if (version === generation) { loading.value = false; pendingFile.value = null; importController = null } }
  }
  function cancelImport() {
    importController?.abort()
    if (importID) void window.electronAPI?.cancelVideoImport?.(importID)
    importID = ''; importController = null; generation++; loading.value = false; pendingFile.value = null
  }
  function applyResolution(value: string) {
    resolution.value = value
    if (value === 'original') { settings.value.width = 0; settings.value.height = 0; return }
    const info = input.value?.info
    if (!info) return
    if (value === 'custom') { settings.value.width = info.width; settings.value.height = info.height; return }
    const short = Number(value)
    const long = { 2160: 3840, 1440: 2560, 1080: 1920, 720: 1280, 480: 854 }[short] ?? Math.round(short * 16 / 9)
    settings.value.width = info.width >= info.height ? long : short
    settings.value.height = info.width >= info.height ? short : long
  }
  function customDimension(axis: 'width' | 'height') {
    const info = input.value?.info; if (!info) return
    const ratio = info.width / info.height
    if (axis === 'width') { settings.value.width = Math.min(info.width, Math.max(2, Number(settings.value.width) || 2)); settings.value.height = Math.max(2, Math.round(settings.value.width / ratio)) }
    else { settings.value.height = Math.min(info.height, Math.max(2, Number(settings.value.height) || 2)); settings.value.width = Math.max(2, Math.round(settings.value.height * ratio)) }
  }
  function reset() {
    if (busy.value) return
    const track = settings.value.audioTrack
    settings.value = defaultVideoSettings(); settings.value.audioTrack = track; resolution.value = 'original'
  }
  function schedule(id: string) { pollTimer = setTimeout(() => { void poll(id) }, 500) }
  async function poll(id: string) {
    if (activeJob.value?.id !== id) return
    try {
      const job = await readVideoJob(id)
      if (activeJob.value?.id !== id) return
      activeJob.value = job
      if (error.value === 'connectionLost') error.value = ''
      if (job.state === 'running' || job.state === 'cancelling') { schedule(id); return }
      if (job.state === 'done' && job.result) {
        const previous = resultJob.value
        resultJob.value = job; saved.value = false; preview.value = 'processed'; previewFailed.value = false
        if (previous && previous.id !== id) await releaseVideoJob(previous.id).catch(() => {})
      } else {
        if (job.state === 'error') error.value = job.error ?? 'processingFailed'
        await releaseVideoJob(id).catch(() => {})
      }
    } catch (err) {
      const code = videoErrorCode(err)
      if (code === 'notFound') { error.value = 'unavailable'; activeJob.value = null; return }
      error.value = 'connectionLost'; schedule(id)
    }
  }
  async function process() {
    if (!input.value || busy.value) return
    starting.value = true; error.value = ''
    const previous = activeJob.value
    try {
      const params = JSON.parse(JSON.stringify(settings.value)) as VideoParams
      const job = await startVideoJob(input.value.id, params)
      activeJob.value = job
      if (previous && previous.id !== resultJob.value?.id) void releaseVideoJob(previous.id).catch(() => {})
      if (pollTimer) clearTimeout(pollTimer)
      schedule(job.id)
    } catch (err) { error.value = videoErrorCode(err) }
    finally { starting.value = false }
  }
  async function cancel() {
    if (loading.value) { cancelImport(); return }
    if (saving.value && resultJob.value) { await window.electronAPI?.cancelVideoSave?.(resultJob.value.id); return }
    if (!activeJob.value || !processing.value) return
    try { await cancelVideoJob(activeJob.value.id); activeJob.value = { ...activeJob.value, state: 'cancelling' } }
    catch (err) { error.value = videoErrorCode(err) }
  }
  async function save() {
    if (!resultJob.value || busy.value) return
    const id = resultJob.value.id
    saving.value = true; error.value = ''
    try {
      if (window.electronAPI?.saveVideoResult) { const result = await window.electronAPI.saveVideoResult(id); if (!result.cancelled) saved.value = true }
      else { await saveVideoInBrowser(id); saved.value = true }
    } catch (err) { error.value = videoErrorCode(err) }
    finally { saving.value = false }
  }
  function reveal() { if (resultJob.value && saved.value) void window.electronAPI?.revealVideoResult?.(resultJob.value.id) }
  return { file, pendingFile, input, settings, resolution, loading, saving, processing, busy, activeJob, resultJob, error, saved, preview, previewFailed, previewURL, dirty, fpsOptions, audioKbps, estimatedBytes, estimatedVideoKbps, outputDimensions, selectedAudio, loadFile, applyResolution, customDimension, reset, process, cancel, save, reveal }
})
