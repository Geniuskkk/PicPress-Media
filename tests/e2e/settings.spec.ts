import { test, expect } from '@playwright/test'

test('settings preserve earlier preferences, follow OS changes and close by keyboard, button or outside click', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('language', 'en')
    localStorage.setItem('batch.rememberImport', 'true')
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('html')).toHaveClass(/dark/)
  const shortcut = await page.evaluate(() => navigator.platform.startsWith('Mac') ? 'Meta+Comma' : 'Control+Comma')
  await page.keyboard.press(shortcut)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('switch')).not.toBeChecked()
  await expect(page.getByTestId('theme-dark')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('theme-auto').click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByTestId('settings-language').selectOption('system')
  await expect(dialog).toHaveAccessibleName('设置')
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).not.toBeVisible()
  await page.getByTestId('settings').click()
  await page.locator('[data-slot="dialog-overlay"]').click({ position: { x: 20, y: 120 } })
  await expect(dialog).not.toBeVisible()
})

test('update feedback stays live while settings are closed', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await page.addInitScript(() => {
    let emit: (state: unknown) => void
    let state: Record<string, unknown> = { current: '2.2.1', automatic: true, phase: 'idle' }
    const release = { version: '2.3.0', size: 4096, skipped: false }
    function change(patch: Record<string, unknown>) {
      state = { ...state, ...patch }
      emit(state)
    }
    Object.assign(window, { electronAPI: { updates: {
      onChange(fn: typeof emit) { emit = fn },
      onSettings() {},
      async run(action: string) {
        if (action === 'check') change({ phase: 'available', release })
        if (action === 'download') change({ phase: 'downloading', progress: { bytes: 2048, speed: 512 } })
        if (action === 'cancel') change({ phase: 'available' })
        if (action === 'disable') change({ automatic: false })
        if (action === 'skip') { release.skipped = true; change({ phase: 'idle', release: undefined }) }
        return state
      },
      async notes(locale: string) { return locale === 'en' ? 'New features' : '### 新功能' },
    } }, finishUpdate: () => change({ phase: 'ready' }) })
  })
  await page.goto('/')
  await page.getByTestId('settings').click()
  const dialog = page.getByRole('dialog')
  await page.screenshot({ path: 'test-results/settings.png', animations: 'disabled' })
  await dialog.getByRole('switch', { name: '自动检查更新' }).uncheck()
  await dialog.getByRole('button', { name: '检查更新' }).click()
  await expect(dialog.getByText('新功能')).toBeVisible()
  await dialog.getByText('跳过此版本').click()
  await expect(page.getByTestId('update-badge')).toHaveCount(0)
  await dialog.getByRole('button', { name: '检查更新' }).click()
  await expect(dialog.getByText('已跳过此版本')).toBeVisible()
  await page.getByTestId('settings-language').selectOption('en')
  await page.getByTestId('theme-dark').click()
  await expect(dialog.getByText('New features')).toBeVisible()
  await page.screenshot({ path: 'test-results/settings-en.png', animations: 'disabled' })
  await dialog.getByText('Download update', { exact: false }).click()
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('value', '2048')
  await dialog.getByText('Cancel', { exact: true }).click()
  await dialog.getByText('Download update', { exact: false }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await page.evaluate(() => (window as any).finishUpdate())
  await expect(page.getByRole('status')).toHaveText('Installer downloaded and verified')
  await page.getByTestId('settings').click()
  await expect(dialog.getByText('Open installer')).toBeEnabled()
  await expect(dialog.getByRole('switch', { name: 'Check for updates automatically' })).not.toBeChecked()
})
