import type { BatchLayout } from './batchFiles'

export function readPreference(key: string, fallback: string): string {
  try { return localStorage.getItem(`batch.${key}`) ?? fallback } catch { return fallback }
}
export function writePreference(key: string, value: string) {
  try { localStorage.setItem(`batch.${key}`, value) } catch { /* Storage can be disabled. */ }
}
export function readLayout(key: string, fallback: BatchLayout): BatchLayout {
  const value = readPreference(key, fallback)
  return value === 'flat' || value === 'folders' ? value : fallback
}
