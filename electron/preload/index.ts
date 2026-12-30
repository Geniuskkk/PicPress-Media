import type { UpdateBridge } from '../../shared/updates'
import { contextBridge, ipcRenderer, webUtils } from 'electron'

// Read the API port injected by the main process via additionalArguments.
// This is synchronous and available before any renderer code runs.
const portArg = process.argv.find((a) => a.startsWith('--api-port='))
const apiPort = portArg ? parseInt(portArg.split('=')[1], 10) : 8080

contextBridge.exposeInMainWorld('electronAPI', {
  /** Port the Go sidecar is listening on (e.g. 52341) */
  apiPort,
  apiToken: process.argv.find(a => a.startsWith('--api-token='))?.slice('--api-token='.length) ?? '',
  registerVideoFile: (file: File, requestID: string) => {
    const path = webUtils.getPathForFile(file)
    if (!path) return Promise.resolve(null)
    return ipcRenderer.invoke('video:register', path, requestID)
  },
  cancelVideoImport: (requestID: string) => ipcRenderer.invoke('video:cancel-import', requestID),
  saveVideoResult: (jobID: string) => ipcRenderer.invoke('video:save', jobID),
  cancelVideoSave: (jobID: string) => ipcRenderer.invoke('video:cancel-save', jobID),
  revealVideoResult: (jobID: string) => ipcRenderer.invoke('video:reveal', jobID),
  updates: {
    run: action => ipcRenderer.invoke('updates:run', action),
    notes: locale => ipcRenderer.invoke('updates:notes', locale),
    onChange(callback) {
      const listener = (_event: Electron.IpcRendererEvent, state: Parameters<typeof callback>[0]) => callback(state)
      ipcRenderer.on('updates:changed', listener)
      return () => { ipcRenderer.off('updates:changed', listener) }
    },
    onSettings(callback) {
      const listener = (_event: Electron.IpcRendererEvent, check: boolean) => callback(check)
      ipcRenderer.on('ui:settings', listener)
      return () => { ipcRenderer.off('ui:settings', listener) }
    },
  } satisfies UpdateBridge,
  setUILocale: (locale: string) => ipcRenderer.send('ui:locale', locale),
  setVideoBusy: (busy: boolean) => ipcRenderer.send('video:busy', busy),
})
