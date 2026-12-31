export const MAX_VIDEO_BYTES = 10_000_000_000
export type VideoMode = 'quality' | 'size' | 'bitrate'
export type VideoFormat = 'mp4' | 'mov' | 'webm'
export interface AudioTrack { index: number; codec: string; language: string; title: string; channels: number; bitrate: number; default: boolean }
export interface VideoInfo {
  name: string; size: number; duration: number; width: number; height: number
  fps: number; frameRate: string; videoCodec: string; videoBitrate: number; videoIndex: number
  audio: AudioTrack[]; subtitleCount: number; extraVideoCount: number; hdr: string; rotation: number
}
export interface VideoInput { id: string; info: VideoInfo; previewUrl: string }
export interface VideoParams {
  mode: VideoMode; format: VideoFormat; quality: number; maxSizeMB: number; bitrateMbps: number
  width: number; height: number; fps: number; speed: 'fast' | 'standard' | 'slow'
  mute: boolean; audioBitrateK: number; audioTrack: number
}
export interface VideoResult { info: VideoInfo; previewUrl: string; name: string; targetBytes: number; metTarget: boolean }
export interface VideoJob {
  id: string; inputId: string; state: 'running' | 'cancelling' | 'done' | 'error' | 'cancelled'
  stage: string; progress: number; attempt: number; elapsed: number; params: VideoParams
  result?: VideoResult; error?: string
}
export interface VideoSaveResult { cancelled: boolean; name?: string }
