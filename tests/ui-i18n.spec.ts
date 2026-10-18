import { mockVideoInput } from './video-fixtures'
import { test, expect, type Page } from '@playwright/test'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import JSZip from 'jszip'

async function switchEnglish(page: Page) {
  await page.getByTestId('language-switch').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
}
async function imageFile(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640; canvas.height = 360
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createLinearGradient(0, 0, 640, 360)
    gradient.addColorStop(0, '#007aff'); gradient.addColorStop(1, '#c4b5fd')
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 640, 360)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  return { name: 'landscape.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}
async function expectEnglish(page: Page) {
  const copy = await page.locator('body').evaluate(body => {
    const clone = body.cloneNode(true) as HTMLElement
    clone.querySelectorAll('[data-testid="language-switch"],script,style').forEach(node => node.remove())
    return clone.textContent
  })
  expect(copy).not.toMatch(/\p{Script=Han}/u)
}

test('system default, manual language override and metadata survive a reload', async ({ page, browser }) => {
  const systemContext = await browser.newContext({ locale: 'en-US' })
  try {
    const systemPage = await systemContext.newPage()
    await systemPage.goto('/')
    await expect(systemPage.getByRole('heading', { name: 'Image & Video Tools' })).toBeVisible()
    await expect(systemPage.locator('html')).toHaveAttribute('lang', 'en')
  } finally { await systemContext.close() }
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '图片处理 & 视频压缩' })).toBeVisible()
  await switchEnglish(page)
  await expect(page).toHaveTitle('PicPress Media - Image & Video Tools')
  await expectEnglish(page)
  await page.screenshot({ path: 'test-results/ui-home-en.png', animations: 'disabled' })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Image & Video Tools' })).toBeVisible()
  await page.getByTestId('language-switch').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.getByRole('heading', { name: '图片处理 & 视频压缩' })).toBeVisible()
})

test('editor keeps media and numeric settings across language changes, with keyboard-operable quality slider', async ({ page }) => {
  await page.goto('/')
  await switchEnglish(page)
  await page.locator('input[accept="image/*"]').setInputFiles(await imageFile(page))
  await expect(page.getByRole('button', { name: 'Process image', exact: true })).toBeEnabled()
  const slider = page.getByRole('slider', { name: 'Quality', exact: true })
  await slider.focus()
  await slider.press('End')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuenow', '99')
  await page.getByRole('spinbutton', { name: 'Width (px)', exact: true }).fill('320')
  await page.getByRole('spinbutton', { name: 'Width (px)', exact: true }).press('Tab')
  await page.getByTestId('language-switch').click()
  await expect(page.getByRole('spinbutton', { name: '宽 (px)', exact: true })).toHaveValue('320')
  await expect(page.getByRole('button', { name: '立即处理' })).toBeEnabled()
  await page.route('**/api/process', route => route.fulfill({ status: 500, body: 'test failure' }))
  await page.getByRole('button', { name: '立即处理' }).click()
  await expect(page.getByRole('alert')).toContainText('图片处理失败')
  await switchEnglish(page)
  await expect(page.getByRole('alert')).toContainText('Could not process this image')
  await expectEnglish(page)
  await page.screenshot({ path: 'test-results/ui-editor-en.png', animations: 'disabled' })
})

test('folder import, live notices, selected ZIP export and dark dialog work in English', async ({ page }) => {
  const fixture = await mkdtemp(path.join(tmpdir(), 'picpress-i18n-'))
  try {
    await page.goto('/')
    const file = await imageFile(page)
    const folder = path.join(fixture, 'Photos')
    await mkdir(path.join(folder, 'Trip'), { recursive: true })
    await writeFile(path.join(folder, 'image.png'), file.buffer)
    await writeFile(path.join(folder, 'Trip', 'image.png'), file.buffer)
    await writeFile(path.join(folder, 'notes.txt'), 'not an image')
    await switchEnglish(page)
    await page.locator('input[webkitdirectory]').setInputFiles(folder)
    const dialog = page.getByRole('dialog', { name: 'Confirm import', exact: true })
    await expect(dialog).toContainText('Found 2 images; skipped 1 other file.')
    await dialog.getByLabel('Folder view', { exact: true }).check()
    await dialog.getByRole('button', { name: 'Confirm import', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Imported 2 images')
    await page.getByRole('button', { name: 'Select all', exact: true }).click()
    await page.getByTestId('language-switch').click()
    await expect(page.getByRole('status')).toContainText('已导入 2 张图片')
    await expect(page.getByText('共 2 张，已选 2 张')).toBeVisible()
    await switchEnglish(page)
    await expectEnglish(page)
    await page.route('**/api/process', route => route.fulfill({ status: 200, contentType: 'image/jpeg', body: file.buffer }))
    await page.getByRole('button', { name: 'Process all 2 images', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Download selected ZIP', exact: true })).toBeEnabled()
    await page.getByTitle('Switch to dark mode').click()
    await page.getByRole('button', { name: 'Download selected ZIP', exact: true }).click()
    const exportDialog = page.getByRole('dialog', { name: 'Export ZIP', exact: true })
    await expect(exportDialog).toHaveCSS('background-color', 'rgb(36, 36, 39)')
    await expect(exportDialog).toContainText('Export 2 images; skip 0 failed images.')
    await page.screenshot({ path: 'test-results/ui-export-en-dark.png', animations: 'disabled' })
    await exportDialog.getByLabel('Keep folder structure', { exact: true }).check()
    const download = page.waitForEvent('download')
    await exportDialog.getByRole('button', { name: 'Export ZIP', exact: true }).click()
    const zip = await JSZip.loadAsync(await readFile((await (await download).path())!))
    expect(Object.values(zip.files).filter(file => !file.dir).map(file => file.name)).toEqual(['Photos/image_picpress.jpg', 'Photos/Trip/image_picpress.jpg'])
    await page.screenshot({ path: 'test-results/ui-batch-en-dark.png', animations: 'disabled' })
    await page.setViewportSize({ width: 960, height: 600 })
    await page.screenshot({ path: 'test-results/ui-batch-en-960.png', animations: 'disabled' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(960)
  } finally { await rm(fixture, { recursive: true, force: true }) }
})

test('video settings and errors translate without reloading the selected video', async ({ page }) => {
  await page.goto('/')
  await switchEnglish(page)
  await mockVideoInput(page)
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fixture') })
  await expect(page.getByText('clip.mp4', { exact: true })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Quality', exact: true })).toHaveAttribute('aria-valuenow', '72')
  await expectEnglish(page)
  await page.route('**/api/video/jobs', route => route.fulfill({ status: 500, json: { error: 'processingFailed' } }))
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Could not compress this video')
  await page.getByTestId('language-switch').click()
  await expect(page.getByRole('alert')).toContainText('视频压缩失败')
  await expect(page.getByText('clip.mp4', { exact: true })).toBeVisible()
})

test('changing language updates an open empty-import dialog without committing files', async ({ page }) => {
  await page.goto('/#/batch')
  await page.locator('input[accept="image/*"]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('unsupported') })
  const dialog = page.getByRole('dialog', { name: '没有可导入的图片', exact: true })
  await expect(dialog).toBeVisible()
  await page.evaluate(async () => { const { setLocale } = await import('/src/i18n/index.ts'); setLocale('en') })
  await expect(page.getByRole('dialog', { name: 'No supported images found', exact: true })).toContainText('Found 0 images; skipped 1 other file.')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('img')).toHaveCount(0)
})
