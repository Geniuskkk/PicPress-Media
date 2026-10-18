import type { VideoInput, VideoJob, VideoParams } from '../../../shared/video'
export type { VideoInput, VideoInfo, VideoJob, VideoParams, VideoResult } from '../../../shared/video'
export { MAX_VIDEO_BYTES } from '../../../shared/video'
const base = window.electronAPI?.apiPort ? `http://127.0.0.1:${window.electronAPI.apiPort}` : ''
export class VideoError extends Error { code: string; constructor(code: string) { super(code); this.code = code } }
export function videoErrorCode(error: unknown) {
  if (error instanceof VideoError) return error.code
  const matches = error instanceof Error ? [...error.message.matchAll(/video:([a-zA-Z]+)/g)] : []
  return matches.at(-1)?.[1] ?? 'connectionLost'
}
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (window.electronAPI?.apiToken) headers.set('Authorization', `Bearer ${window.electronAPI.apiToken}`)
  const response = await fetch(`${base}/api/video${path}`, { ...options, headers })
  if (!response.ok) {
    const value = await response.json().catch(() => ({ error: 'processingFailed' })) as { error?: string }
    throw new VideoError(value.error ?? 'processingFailed')
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
export async function registerVideo(file: File, signal: AbortSignal, requestID: string): Promise<VideoInput> {
  if (window.electronAPI?.registerVideoFile) {
    const result = await window.electronAPI.registerVideoFile(file, requestID)
    if (result) return result
  }
  signal.throwIfAborted()
  const form = new FormData(); form.set('file', file)
  return request<VideoInput>('/inputs', { method: 'POST', body: form, signal })
}
export const startVideoJob = (inputId: string, params: VideoParams) => request<VideoJob>('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inputId, params }) })
export const readVideoJob = (id: string) => request<VideoJob>(`/jobs/${id}`, { signal: AbortSignal.timeout(10_000) })
export const cancelVideoJob = (id: string) => request<void>(`/jobs/${id}/cancel`, { method: 'POST' })
export const releaseVideoJob = (id: string) => request<void>(`/jobs/${id}`, { method: 'DELETE' })
export const releaseVideoInput = (id: string) => request<void>(`/inputs/${id}`, { method: 'DELETE' })
export function videoMediaURL(path: string) { return /^\/api\/video\/media\/[a-f0-9]{48}$/.test(path) ? base + path : '' }
export function saveVideoInBrowser(id: string) {
  // Browser development uses a native download stream, never a renderer Blob.
  // The capability URL is supplied by the task snapshot and carries no source path.
  return readVideoJob(id).then(job => {
    if (!job.result) throw new VideoError('notFound')
    const anchor = document.createElement('a')
    anchor.href = videoMediaURL(job.result.previewUrl) + '?download=1'
    anchor.download = job.result.name
    anchor.click()
  })
}
export function formatVideoSize(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`
  if (bytes >= 1000) return `${(bytes / 1000).toFixed(1)} KB`
  return `${bytes} B`
}
export function formatDuration(seconds: number) {
  const rounded = Math.max(0, Math.floor(seconds))
  return `${Math.floor(rounded / 3600) ? `${Math.floor(rounded / 3600)}:` : ''}${String(Math.floor(rounded / 60) % 60).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`
}
