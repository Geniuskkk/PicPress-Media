export type UpdateAction = 'state' | 'check' | 'enable' | 'disable' | 'skip' | 'download' | 'cancel' | 'open' | 'reveal' | 'releases'
export interface UpdateState {
  current: string
  automatic: boolean
  phase: 'idle' | 'checking' | 'current' | 'available' | 'choosing' | 'downloading' | 'ready' | 'opening'
  error?: 'checkFailed' | 'downloadFailed' | 'verifyFailed' | 'openFailed' | 'settingsFailed'
  release?: { version: string; size?: number; skipped: boolean }
  progress?: { bytes: number; speed: number }
}
export interface UpdateBridge {
  run(action: UpdateAction): Promise<UpdateState>
  notes(locale: string): Promise<string>
  onChange(callback: (state: UpdateState) => void): () => void
  onSettings(callback: (check: boolean) => void): () => void
}
