import { app, ipcMain, Menu, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

let locale = 'en'
export const text = (zh: string, en: string) => locale === 'zh-CN' ? zh : en

export function trusted(event: IpcMainInvokeEvent, window: BrowserWindow | null) {
  if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error('forbidden')
  const url = event.senderFrame.url
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    if (new URL(url).origin !== new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin) throw new Error('forbidden')
  } else if (!url.startsWith('file://') || resolve(fileURLToPath(url)) !== resolve(__dirname, '../renderer', MAIN_WINDOW_VITE_NAME, 'index.html')) {
    throw new Error('forbidden')
  }
}

export function installUI(getWindow: () => BrowserWindow | null) {
  function show(check: boolean) {
    const window = getWindow()
    window?.show()
    window?.focus()
    window?.webContents.send('ui:settings', check)
  }
  function menu() {
    if (process.platform !== 'darwin') return
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: app.name, submenu: [
        { role: 'about' },
        { label: text('设置…', 'Settings…'), accelerator: 'Cmd+,', click: () => show(false) },
        { label: text('检查更新…', 'Check for Updates…'), click: () => show(true) },
        { type: 'separator' }, { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
      ] },
      { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }, { role: 'help' },
    ]))
  }
  menu()
  ipcMain.on('ui:locale', (event, value: unknown) => {
    try { trusted(event, getWindow()) } catch { return }
    if ((value === 'zh-CN' || value === 'en') && locale !== value) { locale = value; menu() }
  })
}
