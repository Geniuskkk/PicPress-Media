import type { UpdateBridge } from '@shared/updates'
import type { VideoInput, VideoSaveResult } from '@shared/video'
declare global {
  interface ElectronAPI {
    readonly updates?: UpdateBridge
    readonly apiPort: number
    readonly apiToken?: string
    registerVideoFile?: (file: File, requestID: string) => Promise<VideoInput | null>
    cancelVideoImport?: (requestID: string) => Promise<void>
    saveVideoResult?: (jobID: string) => Promise<VideoSaveResult>
    cancelVideoSave?: (jobID: string) => Promise<void>
    revealVideoResult?: (jobID: string) => Promise<void>
    setUILocale?: (locale: string) => void
    setVideoBusy?: (busy: boolean) => void
  }
  interface Window { readonly electronAPI?: ElectronAPI }
}
