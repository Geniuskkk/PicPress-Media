import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { UpdateAction, UpdateState } from '../../shared/updates'
import { downloadInstaller, IntegrityError, latestRelease, newer, releaseNotes, releasesURL, verifyInstaller, type Release } from './releases'
import { text, trusted } from './ui'

let getWindow: () => BrowserWindow | null
let state: UpdateState
let prefs: { automatic?: boolean; day?: string; skipped?: string; latest?: string } = {}
let prefsPath: string
let release: Release | undefined
let installer = ''
let check: AbortController | undefined
let manual = false
let transfer: { controller: AbortController; done: Promise<void> } | undefined

function update(patch: Partial<UpdateState>) {
  state = { ...state, ...patch }
  const window = getWindow()
  if (window && !window.isDestroyed()) window.webContents.send('updates:changed', state)
}
function save() {
  try {
    writeFileSync(prefsPath + '.tmp', JSON.stringify(prefs), { mode: 0o600 })
    renameSync(prefsPath + '.tmp', prefsPath)
  } catch { update({ error: 'settingsFailed' }) }
}

async function checkVersion(requested: boolean) {
  if (check) { manual ||= requested; return }
  if (transfer || state.phase === 'opening') return
  const previous = state
  manual = requested
  check = new AbortController()
  update({ phase: 'checking', error: undefined })
  try {
    const latest = await latestRelease(check.signal)
    prefs.latest = latest.version
    if (!release || release.version !== latest.version || release.asset?.digest !== latest.asset?.digest) installer = ''
    release = newer(latest.version, state.current) ? latest : undefined
    const skipped = latest.version === prefs.skipped
    if (release && (manual || !skipped)) {
      update({ phase: installer ? 'ready' : 'available', release: { version: latest.version, size: latest.asset?.size, skipped } })
    } else update({ phase: release ? 'idle' : 'current', release: undefined })
  } catch {
    update({ phase: previous.phase, error: manual ? 'checkFailed' : undefined })
  } finally {
    check = undefined
    save()
  }
}

async function download(signal: AbortSignal) {
  const window = getWindow()
  const asset = release?.asset
  if (!window || !release || !asset) return
  const version = release.version
  update({ phase: 'choosing', error: undefined })
  try {
    const extension = extname(asset.name)
    const result = await dialog.showSaveDialog(window, {
      title: text('保存安装包', 'Save installer'),
      defaultPath: join(app.getPath('downloads'), asset.name),
      filters: [{ name: 'PicPress Media', extensions: [extension.slice(1)] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    })
    if (result.canceled || !result.filePath || signal.aborted) { update({ phase: 'available' }); return }
    if (extname(result.filePath).toLowerCase() !== extension.toLowerCase()) throw new Error('Invalid extension')
    update({ phase: 'downloading', progress: { bytes: 0, speed: 0 } })
    await downloadInstaller(version, asset, result.filePath, signal,
      (bytes, speed) => update({ progress: { bytes, speed } }))
    installer = result.filePath
    update({ phase: 'ready', progress: undefined })
  } catch (error) {
    update({ phase: 'available', progress: undefined, error: signal.aborted ? undefined :
      error instanceof IntegrityError ? 'verifyFailed' : 'downloadFailed' })
  }
}

async function run(action: UpdateAction) {
  switch (action) {
    case 'enable':
    case 'disable':
      prefs.automatic = action === 'enable'
      update({ automatic: prefs.automatic })
      save()
      break
    case 'check': void checkVersion(true); break
    case 'skip':
      if (state.phase === 'available' && release) {
        prefs.skipped = release.version
        update({ phase: 'idle', release: undefined, error: undefined })
        save()
      }
      break
    case 'download':
      if (state.phase === 'available' && !transfer && release?.asset) {
        const controller = new AbortController()
        transfer = { controller, done: download(controller.signal).finally(() => { transfer = undefined }) }
      }
      break
    case 'cancel': transfer?.controller.abort(); break
    case 'open':
      if (state.phase !== 'ready' || !installer || !release?.asset) break
      update({ phase: 'opening', error: undefined })
      try {
        await verifyInstaller(installer, release.asset)
      } catch {
        installer = ''
        update({ phase: 'available', error: 'verifyFailed' })
        break
      }
      update({ phase: 'ready', error: await shell.openPath(installer).catch(() => 'failed') ? 'openFailed' : undefined })
      break
    case 'reveal': if (state.phase === 'ready' && installer) shell.showItemInFolder(installer); break
    case 'releases':
      await shell.openExternal(state.release ? `${releasesURL}/tag/v${state.release.version}` : releasesURL)
        .catch(() => update({ error: 'openFailed' }))
      break
  }
  return state
}

export function installUpdates(window: () => BrowserWindow | null) {
  getWindow = window
  prefsPath = join(app.getPath('userData'), 'updates.json')
  try {
    const data = JSON.parse(readFileSync(prefsPath, 'utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) prefs = data
  } catch { /* First launch or unusable preferences. */ }
  const today = new Date().toDateString()
  state = { current: app.getVersion(), automatic: prefs.automatic !== false, phase: 'idle' }
  ipcMain.handle('updates:run', (event, action: UpdateAction) => {
    trusted(event, getWindow())
    return run(action)
  })
  ipcMain.handle('updates:notes', (event, language: string) => {
    trusted(event, getWindow())
    return release && state.release ? releaseNotes(release, language) : ''
  })
  if (state.automatic && prefs.day !== today) {
    prefs.day = today
    save()
    void checkVersion(false)
  } else if (state.automatic && typeof prefs.latest === 'string' && /^\d+\.\d+\.\d+$/.test(prefs.latest)
    && newer(prefs.latest, state.current) && prefs.latest !== prefs.skipped) {
    // Restore the badge without trusting a locally cached installer URL or digest.
    state.release = { version: prefs.latest, skipped: false }
  }
}

export async function confirmUpdateQuit() {
  if (!transfer) return true
  const answer = await dialog.showMessageBox({
    type: 'question', message: text('退出会取消更新下载并删除未完成的安装包。', 'Quitting cancels the update download and removes the partial installer.'),
    buttons: [text('继续下载', 'Keep downloading'), text('取消下载并退出', 'Cancel download and quit')],
    defaultId: 0, cancelId: 0,
  })
  return answer.response === 1
}
export async function cancelUpdateIO() {
  check?.abort()
  transfer?.controller.abort()
  await transfer?.done
}
