import { app, BrowserWindow, dialog, nativeImage, Menu } from 'electron'
import { join, resolve } from 'path'
import { startSidecar, waitForReady, killSidecar, apiToken } from './sidecar'
import { installVideoBridge, confirmVideoQuit, cancelVideoIO } from './video'
import { installUI } from './ui'
import { installUpdates, confirmUpdateQuit, cancelUpdateIO } from './updates'
import squirrelStartup from 'electron-squirrel-startup'

// In dev:  __dirname = <project>/.vite/build  → root = ../..
// In prod: __dirname = inside app bundle resources
const projectRoot = app.isPackaged ? process.resourcesPath : resolve(__dirname, '../..')

function getAppIcon(): Electron.NativeImage {
  if (app.isPackaged) {
    if (process.platform === 'win32') return nativeImage.createFromPath(join(projectRoot, 'icon.ico'))
    if (process.platform === 'linux') return nativeImage.createFromPath(join(projectRoot, 'icons', '512x512.png'))
    return nativeImage.createFromPath(join(projectRoot, 'icons', '1024x1024.png'))
  }
  // nativeImage supports PNG across platforms; ICNS is only a packaging asset.
  return nativeImage.createFromPath(join(projectRoot, 'build', 'icons', '1024x1024.png'))
}

let mainWindow: BrowserWindow | null = null
let apiPort = 0
// Track whether the user triggered a real quit (Cmd+Q / File→Quit).
// On macOS, closing the window should only hide it, not quit the app.
let isQuitting = false

function createWindow(): void {
  // Remove the default application menu on non-macOS platforms
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'PicPress Media',
    icon: getAppIcon(),
    show: false,
    webPreferences: {
      // Pass apiPort as a CLI argument so the preload script can read it
      // synchronously without any IPC round-trip.
      additionalArguments: [`--api-port=${apiPort}`, `--api-token=${apiToken}`],
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    // Use native traffic-light buttons on macOS
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 16, y: 14 } } : {}),
  })

  // Load the frontend
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`))
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  // ── macOS window-close behaviour ──────────────────────────────────────────
  // Clicking the red ✕ button hides the window instead of quitting the app.
  // The app stays alive in the Dock. Cmd+Q (or File → Quit) sets isQuitting=true
  // first via 'before-quit', so that path actually destroys the window.
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault()
      if (process.platform === 'darwin') mainWindow?.hide()
      else app.quit()
    }
  })
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function bootstrap(): Promise<void> {
  // Set Dock icon before anything else (macOS only, works in dev mode too)
  if (process.platform === 'darwin') {
    const icon = getAppIcon()
    if (!icon.isEmpty()) app.dock?.setIcon(icon)
  }

  try {
    apiPort = await startSidecar()
    await waitForReady(apiPort)
  } catch (err) {
    dialog.showErrorBox(
      'PicPress Media — Startup Error',
      String(err instanceof Error ? err.message : err)
    )
    app.quit()
    return
  }

  installUI(() => mainWindow)
  installUpdates(() => mainWindow)
  installVideoBridge(() => mainWindow, () => apiPort)
  createWindow()
}

// Squirrel invokes the executable during installation and removal.
// Exit before starting the sidecar or creating a window for these events.
if (squirrelStartup || !app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(bootstrap)
app.on('second-instance', () => { mainWindow?.show(); mainWindow?.focus() })

// ── App lifecycle ─────────────────────────────────────────────────────────────

// macOS: clicking the Dock icon should show the window if it was hidden
app.on('activate', () => {
  if (squirrelStartup || !apiPort || isQuitting) return
  if (mainWindow) {
    mainWindow.show()
  } else {
    // Window was never created (shouldn't happen, but defensive)
    createWindow()
  }
})

// Set the flag before any window's 'close' handler fires
let checkingQuit = false
app.on('before-quit', (event) => {
  if (isQuitting || !apiPort) { isQuitting = true; return }
  event.preventDefault()
  if (checkingQuit) return
  checkingQuit = true
  void confirmVideoQuit(mainWindow).then(quit => quit && confirmUpdateQuit()).then(quit => {
    checkingQuit = false
    if (quit) { isQuitting = true; app.quit() }
  }).catch(() => { checkingQuit = false })
})

// Kill the Go sidecar when Electron is about to exit.
// will-quit is not async-aware, so we preventDefault to keep the app alive
// while killSidecar() runs, then exit explicitly when done.
app.on('will-quit', (event) => {
  event.preventDefault()
  Promise.all([cancelVideoIO(), cancelUpdateIO()]).then(() => killSidecar())
    .catch((err) => console.error('[sidecar] kill error:', err))
    .finally(() => app.exit(0))
})

// Windows / Linux: quit the app when all windows are closed
// macOS: do NOT quit — keep the app running in the Dock
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
