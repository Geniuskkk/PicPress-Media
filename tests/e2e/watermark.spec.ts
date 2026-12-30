import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { darkMode, language } from './preferences'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const preview = (p: Page) => p.getByTestId('watermark-preview')
const watermarkOnly = (p: Page) => p.getByRole('switch', { name: '仅添加水印' })
const exportFormat = (p: Page) => p.getByRole('combobox', { name: '导出格式' })

async function fixture(page: Page, width: number, height: number, color: string) {
  const data = await page.evaluate(({ width, height, color }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL().split(',')[1]!
  }, { width, height, color })
  return { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}

async function open(page: Page, width = 800, height = 600) {
  await page.goto('/')
  await page.locator('input[accept="image/*"]').setInputFiles(await fixture(page, width, height, '#fff'))
  await expect(button(page, '立即处理')).toBeEnabled()
  await button(page, 'png').click()
  await button(page, '水印').click()
  await expect(page.getByRole('switch')).not.toBeChecked()
}
async function echoPNG(page: Page) {
  const uploads: Blob[] = []
  await page.route('**/api/process', async route => {
    const req = route.request()
    const form = await new Response(req.postDataBuffer(), { headers: req.headers() }).formData()
    const file = form.get('file') as File
    uploads.push(file)
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(await file.arrayBuffer()) })
  })
  return uploads
}

async function download(page: Page) {
  const result = page.waitForEvent('download')
  await button(page, '下载').click()
  return readFile(await (await result).path())
}

async function bounds(page: Page, buffer?: Buffer) {
  return page.evaluate(async data => {
    let canvas = document.querySelector<HTMLCanvasElement>('[data-testid=watermark-preview]')!
    if (data) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d')!.drawImage(image, 0, 0)
    }
    const { width, height } = canvas
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    let x1 = width, y1 = height, x2 = -1, y2 = -1
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! > 200 && pixels[i + 1]! < 20 && pixels[i + 3]! > 128) {
        const x = (i / 4) % width, y = Math.floor(i / 4 / width)
        x1 = Math.min(x1, x); x2 = Math.max(x2, x)
        y1 = Math.min(y1, y); y2 = Math.max(y2, y)
      }
    }
    return { width, height, x1, x2, y1, y2, cornerAlpha: pixels[3] }
  }, buffer?.toString('base64'))
}

test('watermark only exports transparent PNG at crop resolution without calling the encoder', async ({ page }) => {
  await page.goto('/')
  const uploads = await echoPNG(page)
  await page.locator('input[accept="image/*"]').setInputFiles(await fixture(page, 800, 600, 'transparent'))
  await expect(button(page, '立即处理')).toBeEnabled()
  await page.getByRole('combobox').selectOption('us-visa')
  await button(page, '水印').click()
  await page.locator('input[type=file]').setInputFiles(await fixture(page, 100, 50, 'red'))
  await expect(watermarkOnly(page)).not.toBeChecked()
  await watermarkOnly(page).check()
  await button(page, '角落').click()
  await page.getByRole('spinbutton', { name: '不透明度' }).fill('100')
  const saving = page.waitForEvent('download')
  const png = await download(page)
  expect((await saving).suggestedFilename()).toBe('sample_picpress.png')
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(await bounds(page, png)).toMatchObject({ width: 600, height: 600, x1: 486, x2: 575, cornerAlpha: 0 })
  await button(page, '基础设置').click()
  await button(page, '自由').click()
  await button(page, '顺时针 90°').click()
  await button(page, '水平翻转').click()
  await button(page, '立即处理').click()
  await expect(page.getByText('处理后:', { exact: false })).toBeVisible()
  expect(await bounds(page, await download(page))).toMatchObject({ width: 600, height: 800 })
  expect(uploads).toHaveLength(0)
})

test('watermark only falls back to PNG for GIF and lets users override it with lossless WebP', async ({ page }) => {
  await page.goto('/')
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
  gif.writeUInt16LE(320, 6)
  gif.writeUInt16LE(240, 8)
  await page.locator('input[accept="image/*"]').setInputFiles({ name: 'sample.gif', mimeType: 'image/gif', buffer: gif })
  await button(page, '水印').click()
  await button(page, '仅供参考').click()
  await watermarkOnly(page).check()
  await expect(page.getByText(/暂不支持按原格式导出/)).toBeVisible()
  const png = await download(page)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await exportFormat(page).selectOption('webp')
  await expect(page.getByText(/暂不支持按原格式导出/)).toHaveCount(0)
  const saving = page.waitForEvent('download')
  const webp = await download(page)
  expect((await saving).suggestedFilename()).toBe('sample_picpress.webp')
  expect(webp.subarray(8, 12).toString()).toBe('WEBP')
  expect(webp.includes('VP8L')).toBe(true)
  expect(await bounds(page, webp)).toMatchObject({ width: 320, height: 240 })
})

test('watermark only sends AVIF at maximum quality without resizing or size limits', async ({ page }) => {
  await open(page)
  await button(page, '仅供参考').click()
  await watermarkOnly(page).check()
  await exportFormat(page).selectOption('avif')
  await page.route('**/api/process', route => route.fulfill({ status: 500 }))
  const pending = page.waitForRequest('**/api/process')
  await button(page, '下载').click()
  const request = await pending
  const form = await new Response(request.postDataBuffer(), { headers: request.headers() }).formData()
  expect(form.get('format')).toBe('avif')
  expect(form.get('quality')).toBe('100')
  expect(form.get('strip_metadata')).toBe('1')
  for (const key of ['output_width', 'output_height', 'max_size_kb']) expect(form.has(key)).toBe(false)
  await expect(page.getByRole('alert')).toContainText('图片处理失败')
  await exportFormat(page).selectOption('png')
  expect(await bounds(page, await download(page))).toMatchObject({ width: 800, height: 600 })
})

test('watermark only suspends size and compression settings and restores them on exit', async ({ page }) => {
  await open(page)
  const uploads = await echoPNG(page)
  await button(page, '基础设置').click()
  const preset = page.getByRole('combobox')
  const width = page.getByRole('spinbutton', { name: '宽 (px)' })
  const height = page.getByRole('spinbutton', { name: '高 (px)' })
  const target = page.getByRole('spinbutton', { name: /目标体积/ })
  const quality = page.getByRole('slider')
  await preset.selectOption('us-visa')
  await target.fill('128')
  await quality.press('ArrowLeft')
  await button(page, 'webp').click()
  await button(page, '水印').click()
  await button(page, '仅供参考').click()
  await download(page)
  expect(uploads).toHaveLength(1)
  await watermarkOnly(page).check()
  await button(page, '基础设置').click()
  await expect(preset).toBeDisabled()
  await expect(width).not.toBeEditable()
  await expect(height).not.toBeEditable()
  await expect(width).toHaveValue('600')
  await expect(height).toHaveValue('600')
  await expect(target).toBeDisabled()
  await expect(quality).toBeDisabled()
  await expect(button(page, 'png')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'webp')).toBeDisabled()
  expect(await bounds(page, await download(page))).toMatchObject({ width: 600, height: 600 })
  expect(uploads).toHaveLength(1)
  await button(page, '水印').click()
  await watermarkOnly(page).uncheck()
  await button(page, '基础设置').click()
  await expect(preset).toBeEnabled()
  await expect(preset).toHaveValue('us-visa')
  await expect(width).toBeEditable()
  await expect(width).toHaveValue('602')
  await expect(height).toHaveValue('602')
  await expect(target).toHaveValue('128')
  await expect(quality).toHaveAttribute('aria-valuenow', '84')
  await expect(button(page, 'webp')).toHaveAttribute('aria-pressed', 'true')
  await download(page)
  expect(uploads).toHaveLength(2)
})

test('watermark only remembers the preference but stays inactive on new images', async ({ page }) => {
  await open(page)
  const uploads = await echoPNG(page)
  await button(page, '仅供参考').click()
  await watermarkOnly(page).check()
  await exportFormat(page).selectOption('webp')
  await page.reload()
  await open(page)
  await expect(watermarkOnly(page)).toHaveCount(0)
  await download(page)
  expect(uploads).toHaveLength(1)
  const enabled = page.getByRole('switch', { name: '启用水印' })
  await enabled.check()
  await expect(watermarkOnly(page)).toBeChecked()
  await expect(exportFormat(page)).toHaveValue('webp')
  await download(page)
  expect(uploads).toHaveLength(1)
  await enabled.uncheck()
  await download(page)
  expect(uploads).toHaveLength(2)
  await enabled.check()
  await language(page, 'en')
  await darkMode(page)
  await expect(page.getByRole('switch', { name: 'Watermark only' })).toBeChecked()
  await expect(page.getByText(/lossless WebP/)).toBeVisible()
})

test('logo coordinates match final pixels after resize, crop, rotation and flip', async ({ page }) => {
  await open(page)
  const uploads = await echoPNG(page)
  await page.getByRole('switch').check()
  await button(page, '图片').click()
  await expect(button(page, '下载')).toBeDisabled()
  await page.locator('input[type=file]').setInputFiles(await fixture(page, 100, 50, 'red'))
  await button(page, '角落').click()
  await page.getByRole('spinbutton', { name: '不透明度' }).fill('100')
  await page.setViewportSize({ width: 960, height: 600 })
  await expect.poll(async () => (await bounds(page)).x2).toBeGreaterThan(0)
  const display = await bounds(page)
  const exported = await bounds(page, await download(page))
  expect(exported).toEqual({ width: 800, height: 600, x1: 656, x2: 775, y1: 516, y2: 575, cornerAlpha: 255 })
  for (const key of ['x1', 'y1', 'x2', 'y2'] as const) {
    const axis = key.startsWith('x') ? 'width' : 'height'
    expect(Math.abs(display[key] * exported[axis] / display[axis] - exported[key])).toBeLessThanOrEqual(1)
  }
  await button(page, '基础设置').click()
  await button(page, '1:1').click()
  await button(page, '顺时针 90°').click()
  await button(page, '水平翻转').click()
  const cropped = await bounds(page, await download(page))
  expect(cropped).toMatchObject({ width: 600, height: 600, x1: 486, x2: 575 })
  expect(uploads).toHaveLength(2)
})

test('download refreshes the edited text and blocks empty or damaged layers', async ({ page }) => {
  await open(page)
  const uploads = await echoPNG(page)
  await button(page, '仅供参考').click()
  const first = await download(page)
  expect((await download(page)).equals(first)).toBe(true)
  expect(uploads).toHaveLength(1)
  const text = page.getByRole('textbox', { name: '水印内容' })
  await text.fill('Private\n[date]')
  expect((await download(page)).equals(first)).toBe(false)
  await text.fill('  ')
  await expect(button(page, '下载')).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('请输入水印文字')
  await button(page, '图片').click()
  await page.locator('input[type=file]').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') })
  await expect(page.getByRole('alert')).toContainText('无法读取图片')
  await expect(button(page, '立即处理')).toBeDisabled()
  await expect(button(page, '下载')).toBeDisabled()
  expect(uploads).toHaveLength(2)
})

test('pointer edits form one undo step, redo and keyboard nudges leave crop locked', async ({ page }) => {
  await open(page)
  await button(page, '仅供参考').click()
  await button(page, '居中').click()
  // The diagonal preset already has handles. Wait for the centered layout to paint.
  const rotate = button(page, '旋转水印')
  await expect(rotate).toBeVisible()
  const box = (await preview(page).boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await expect.poll(async () => {
    const handle = (await rotate.boundingBox())!
    return Math.abs(handle.x + handle.width / 2 - x)
  }).toBeLessThan(1)
  const crop = await page.locator('cropper-selection').boundingBox()
  const knob = button(page, '缩放水印')
  const before = (await knob.boundingBox())!
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y + 30, { steps: 12 })
  await page.mouse.up()
  const offset = async () => Math.round((await knob.boundingBox())!.x - before.x)
  await expect.poll(offset).toBe(90)
  await page.keyboard.press('Control+z')
  await expect.poll(offset).toBe(0)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(offset).toBe(90)
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(offset).toBeGreaterThan(99)
  expect(await page.locator('cropper-selection').boundingBox()).toEqual(crop)
  await page.keyboard.press('Delete')
  await expect(page.getByRole('switch')).not.toBeChecked()
  await button(page, '撤销').click()
  await expect(preview(page)).toBeVisible()
})

test('layers, logo, templates and local settings survive a reload with watermark off', async ({ page }) => {
  await open(page)
  await button(page, '查看全部').click()
  await page.getByRole('dialog').getByRole('button', { name: '证件防盗用' }).click()
  await expect(page.locator('#wm-text')).toHaveValue(/\[date\]/)
  await button(page, '添加水印').click()
  await button(page, '图片').click()
  await page.locator('input[type=file]').setInputFiles(await fixture(page, 120, 80, 'red'))
  await button(page, '角落').click()
  await button(page, '隐藏').first().click()
  await expect(button(page, '显示')).toHaveCount(1)
  await button(page, '显示').click()
  await button(page, '上移一层').last().click()
  await button(page, '查看全部').click()
  await page.getByRole('dialog').getByRole('button', { name: '禁止转载' }).click()
  await expect(button(page, 'sample.png')).toHaveCount(1)
  await button(page, '保存模板').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('Local')
  await dialog.getByRole('button', { name: '保存模板' }).click()
  await expect(button(page, 'Local')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await open(page)
  await page.getByRole('switch').check()
  await expect(button(page, 'sample.png')).toHaveCount(1)
  await button(page, '查看全部').click()
  await button(page, '重命名').click()
  await dialog.getByRole('textbox').fill('Personal')
  await button(page, '重命名').click()
  await button(page, 'Personal').click()
  await expect(button(page, '隐藏')).toHaveCount(2)
  await expect(button(page, '下载')).toBeEnabled()
  await language(page, 'en')
  await darkMode(page)
  await page.setViewportSize({ width: 960, height: 600 })
  await expect(button(page, 'Process image')).toBeInViewport()
  await expect.poll(() => page.locator('.watermark').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('a stale response can never download after edits during processing', async ({ page }) => {
  await open(page)
  await button(page, '仅供参考').click()
  const downloads: string[] = []
  page.on('download', d => downloads.push(d.suggestedFilename()))
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/process', async route => {
    await waiting
    await route.fulfill({ contentType: 'image/png', body: 'old' })
  })
  const request = page.waitForRequest('**/api/process')
  await button(page, '下载').click()
  await request
  await page.locator('#wm-text').fill('new')
  release()
  await expect(page.getByRole('alert')).toContainText('设置已更改')
  expect(downloads).toEqual([])
  await expect(page.locator('#wm-text')).toHaveValue('new')
})

test('drag handles rotate and resize, with template overwrite and deletion', async ({ page }) => {
  await open(page)
  await button(page, '仅供参考').click()
  await button(page, '居中').click()
  const spin = page.getByRole('spinbutton', { name: '旋转角度' })
  const rect = (await preview(page).boundingBox())!
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  // Wait for the next preview frame to place the rotation handle directly above the center.
  const rotation = button(page, '旋转水印')
  await expect.poll(async () => {
    const rect = await rotation.boundingBox()
    return rect ? Math.abs(rect.x + rect.width / 2 - x) : Infinity
  }).toBeLessThan(1)
  await rotation.hover()
  await page.mouse.down()
  await page.mouse.move(x + 100, y, { steps: 8 })
  await page.mouse.up()
  await expect(spin).toHaveValue('90')
  await button(page, '居中').click()
  await expect.poll(async () => (await button(page, '缩放水印').boundingBox())!.x).toBeGreaterThan(x + 50)
  const scale = (await button(page, '缩放水印').boundingBox())!
  await page.mouse.move(scale.x + 12, scale.y + 12)
  await page.mouse.down()
  await page.mouse.move(x + (scale.x + 12 - x) / 2, y + (scale.y + 12 - y) / 2, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByRole('spinbutton', { name: '字号' })).toHaveValue('7')
  await button(page, '保存模板').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('One')
  await dialog.getByRole('button', { name: '保存模板' }).click()
  await button(page, 'One').click()
  await page.locator('#wm-text').fill('Updated')
  await button(page, '查看全部').click()
  await button(page, '覆盖').click()
  await button(page, '覆盖').click()
  await button(page, 'One').click()
  await expect(page.locator('#wm-text')).toHaveValue('Updated')
  await button(page, '查看全部').click()
  await dialog.getByRole('button', { name: '删除' }).click()
  await dialog.getByRole('button', { name: '删除' }).click()
  await expect(dialog.getByText('尚未保存模板')).toBeVisible()
})

test('invisible glyphs, excessive density and failed encoding cannot leak an unmarked original', async ({ page }) => {
  await open(page)
  let requests = 0
  await page.route('**/api/process', async route => {
    requests++
    await route.fulfill({ status: 500, body: 'encoding failed' })
  })
  await button(page, '仅供参考').click()
  await page.locator('#wm-text').fill('\u200b')
  await button(page, '下载').click()
  await expect(page.getByRole('alert')).toContainText('无法绘制')
  expect(requests).toBe(0)
  await page.locator('#wm-text').fill('X')
  await button(page, '平铺').click()
  await page.getByRole('combobox', { name: '尺寸单位' }).selectOption('px')
  await page.getByRole('spinbutton', { name: '字号' }).fill('1')
  await page.getByRole('combobox', { name: '平铺间距' }).selectOption('custom')
  await page.getByRole('spinbutton', { name: /水平间距/ }).fill('0')
  await page.getByRole('spinbutton', { name: /垂直间距/ }).fill('0')
  await expect(button(page, '下载')).toBeDisabled()
  await button(page, '仅供参考').click()
  await button(page, '下载').click()
  await expect(page.getByRole('alert')).toContainText('图片处理失败')
  await expect(page.locator('#wm-text')).toHaveValue('仅供参考')
  expect(requests).toBe(1)
})
