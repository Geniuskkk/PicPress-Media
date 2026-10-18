import { app, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { access, lstat, realpath, rename, stat, statfs, unlink } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { MAX_VIDEO_BYTES, type VideoInput, type VideoJob, type VideoSaveResult } from '../../shared/video'
import { apiToken, controlToken } from './sidecar'

let locale: 'zh-CN' | 'en' = 'en'
let reportedBusy = false
let getWindow: () => BrowserWindow | null
let getPort: () => number
const imports = new Map<string, AbortController>()
const saves = new Map<string, { controller: AbortController; done: Promise<VideoSaveResult> }>()
const sources = new Set<string>()
const saved = new Map<string, string>()
const validID = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value)
const text = (zh: string, en: string) => locale === 'zh-CN' ? zh : en
function trusted(event: IpcMainInvokeEvent) {
  const window = getWindow()
  if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error('forbidden')
  const url = event.senderFrame.url
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    if (new URL(url).origin !== new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin) throw new Error('forbidden')
  } else {
    if (!url.startsWith('file://') || resolve(fileURLToPath(url)) !== resolve(join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`))) throw new Error('forbidden')
  }
}
async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(`http://127.0.0.1:${getPort()}/api/video${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiToken}`, ...options.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'processingFailed' })) as { error: string }
    throw new Error(`video:${body.error}`)
  }
  return response
}
export function installVideoBridge(window: () => BrowserWindow | null, port: () => number) {
  getWindow = window; getPort = port
  ipcMain.on('video:locale', (event, value: unknown) => { try { trusted(event) } catch { return }; if (value === 'zh-CN' || value === 'en') locale = value })
  ipcMain.on('video:busy', (event, value: unknown) => { try { trusted(event) } catch { return }; reportedBusy = value === true })
  ipcMain.handle('video:register', async (event, path: unknown, requestID: unknown): Promise<VideoInput> => {
    trusted(event)
    if (typeof path !== 'string' || path.length > 32768 || path.includes('\0') || typeof requestID !== 'string' || !/^[\w-]{1,80}$/.test(requestID)) throw new Error('video:fileUnavailable')
    const controller = new AbortController(); imports.set(requestID, controller)
    try {
      const source = await realpath(path)
      const info = await stat(source)
      if (!info.isFile() || info.size === 0) throw new Error('video:invalidVideo')
      if (info.size > MAX_VIDEO_BYTES) throw new Error('video:fileTooLarge')
      await access(source)
      const response = await api('/inputs/local', { method: 'POST', signal: controller.signal, headers: { 'X-PicPress-Control': controlToken }, body: JSON.stringify({ path: source }) })
      const input = await response.json() as VideoInput
      sources.add(source)
      return input
    } catch (error) {
      if (controller.signal.aborted) throw new Error('video:cancelled')
      if (error instanceof Error && error.message.startsWith('video:')) throw error
      throw new Error('video:fileUnavailable')
    } finally { imports.delete(requestID) }
  })
  ipcMain.handle('video:cancel-import', (event, id: unknown) => { trusted(event); if (typeof id === 'string') imports.get(id)?.abort() })
  ipcMain.handle('video:save', (event, id: unknown) => {
    trusted(event)
    if (!validID(id) || saves.has(id)) throw new Error('video:busy')
    const controller = new AbortController()
    const done = saveResult(id, controller.signal).finally(() => saves.delete(id))
    saves.set(id, { controller, done })
    return done
  })
  ipcMain.handle('video:cancel-save', (event, id: unknown) => { trusted(event); if (typeof id === 'string') saves.get(id)?.controller.abort() })
  ipcMain.handle('video:reveal', (event, id: unknown) => { trusted(event); if (typeof id === 'string' && saved.has(id)) shell.showItemInFolder(saved.get(id)!) })
}
async function fileIdentity(path: string) { try { const s = await lstat(path); return `${s.dev}:${s.ino}:${s.mtimeMs}:${s.size}` } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''; throw error } }
async function saveResult(id: string, signal: AbortSignal): Promise<VideoSaveResult> {
  let temporary = ''
  try {
    const job = await (await api(`/jobs/${id}`)).json() as VideoJob
    if (job.state !== 'done' || !job.result) throw new Error('video:notFound')
    const window = getWindow(); if (!window) throw new Error('video:unavailable')
    const choice = await dialog.showSaveDialog(window, {
      title: text('保存视频', 'Save video'), defaultPath: join(app.getPath('downloads'), basename(job.result.name)),
      filters: [{ name: job.params.format.toUpperCase(), extensions: [job.params.format] }],
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    })
    if (choice.canceled || !choice.filePath || signal.aborted) return { cancelled: true }
    const destination = resolve(choice.filePath)
    const parent = await realpath(dirname(destination))
    const actual = join(parent, basename(destination))
    const identity = await fileIdentity(actual)
    const sourceReal = await realpath(actual).catch(() => actual)
    if (sources.has(sourceReal)) throw new Error('video:sourceOverwrite')
    if (identity) {
      const targetStat = await stat(actual)
      for (const source of sources) { const sourceStat = await stat(source).catch(() => null); if (sourceStat && sourceStat.dev === targetStat.dev && sourceStat.ino === targetStat.ino) throw new Error('video:sourceOverwrite') }
    }
    const disk = await statfs(parent).catch(() => null)
    if (disk && disk.bavail * disk.bsize < job.result.info.size) throw new Error('video:diskSpace')
    temporary = join(parent, `.picpress-${randomBytes(16).toString('hex')}.part`)
    const response = await api(`/jobs/${id}/file`, { signal })
    if (!response.body) throw new Error('video:saveFailed')
    await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), createWriteStream(temporary, { flags: 'wx', mode: 0o600 }), { signal })
    signal.throwIfAborted()
    if (await fileIdentity(actual) !== identity) throw new Error('video:destinationChanged')
    await rename(temporary, actual); temporary = ''
    saved.set(id, actual)
    return { cancelled: false, name: basename(actual) }
  } catch (error) {
    if (signal.aborted) return { cancelled: true }
    if ((error as NodeJS.ErrnoException).code === 'ENOSPC') throw new Error('video:diskSpace')
    if (error instanceof Error && error.message.startsWith('video:')) throw error
    throw new Error('video:saveFailed')
  } finally { if (temporary) await unlink(temporary).catch(() => {}) }
}
export async function videoIsBusy() {
  if (imports.size || saves.size) return true
  try { return ((await (await api('/activity')).json()) as { active: boolean }).active }
  catch { return reportedBusy }
}
export async function confirmVideoQuit(window: BrowserWindow | null) {
  if (!await videoIsBusy()) return true
  const options = {
    type: 'question' as const,
    title: text('视频任务仍在进行', 'Video task in progress'),
    message: text('退出会取消当前视频任务，临时结果将被清理。已保存的视频不会删除。', 'Quitting cancels the current video task and removes temporary results. Saved videos are kept.'),
    buttons: [text('继续处理', 'Keep working'), text('取消任务并退出', 'Cancel task and quit')],
    defaultId: 0, cancelId: 0,
  }
  const result = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
  return result.response === 1
}
export async function cancelVideoIO() {
  for (const controller of imports.values()) controller.abort()
  const waiting = [...saves.values()]
  for (const operation of waiting) operation.controller.abort()
  await Promise.allSettled(waiting.map(operation => operation.done))
}
