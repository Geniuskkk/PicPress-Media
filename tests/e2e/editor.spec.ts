import { darkMode } from './preferences'
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function openImage(page: Page, exif = false, size = { width: 800, height: 400 }, drop = false) {
  await page.goto('/')
  const base64 = await page.evaluate(({ exif, size }) => {
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')!
    const w = size.width / 2, h = size.height / 2
    ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#00ff00'; ctx.fillRect(w, 0, w, h)
    ctx.fillStyle = '#0000ff'; ctx.fillRect(0, h, w, h)
    ctx.fillStyle = '#ffff00'; ctx.fillRect(w, h, w, h)
    return canvas.toDataURL(exif ? 'image/jpeg' : 'image/png', 1).split(',')[1]!
  }, { exif, size })
  let buffer = Buffer.from(base64, 'base64')
  if (exif) {
    // JPEG APP1 / TIFF orientation 6: the browser must rotate 90° clockwise.
    const orientation = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex')
    buffer = Buffer.concat([buffer.subarray(0, 2), orientation, buffer.subarray(2)])
  }
  if (drop) {
    const transfer = await page.evaluateHandle(base64 => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'large.png', { type: 'image/png' }))
      return data
    }, buffer.toString('base64'))
    await page.getByText('拖拽图片到此处', { exact: true }).dispatchEvent('drop', { dataTransfer: transfer })
    await transfer.dispose()
  } else await page.locator('input[accept="image/*"]').setInputFiles({
    name: exif ? 'portrait.jpg' : 'quadrants.png', mimeType: exif ? 'image/jpeg' : 'image/png', buffer,
  })
  await expect(page.getByRole('button', { name: '立即处理' })).toBeEnabled()
}

async function exportedPixels(page: Page, checkEdges = false) {
  let upload: Buffer | null = null
  await page.route('**/api/process', async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), {
      headers: { 'Content-Type': request.headers()['content-type']! },
    }).formData()
    expect(form.has('rotate')).toBe(false)
    expect(form.has('flip_h')).toBe(false)
    expect(form.has('crop_x')).toBe(false)
    upload = Buffer.from(await (form.get('file') as File).arrayBuffer())
    await route.fulfill({ status: 200, contentType: 'image/png', body: upload })
  })
  await page.getByRole('button', { name: '立即处理' }).click()
  await expect(page.getByText('处理后:', { exact: false })).toBeVisible()
  expect(upload).not.toBeNull()
  if (checkEdges) {
    const minimumAlpha = await page.evaluate(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data
      let min = 255
      for (let i = 3; i < pixels.length; i += 4) min = Math.min(min, pixels[i]!)
      return min
    }, (upload as Buffer).toString('base64'))
    expect(minimumAlpha).toBe(255)
  }
  return samplePixels(page, upload!)
}

async function samplePixels(page: Page, png: Buffer) {
  return page.evaluate(async base64 => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const points = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]
    return { width: image.width, height: image.height,
      colors: points.map(([x, y]) => [...ctx.getImageData(image.width * x!, image.height * y!, 1, 1).data]) }
  }, png.toString('base64'))
}

for (const scenario of [
  { name: 'original resolution', buttons: [], width: 800, height: 400, colors: [[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,0,255]] },
  { name: 'counterclockwise rotation', buttons: ['逆时针 90°'], width: 400, height: 800, colors: [[0,255,0,255],[255,255,0,255],[255,0,0,255],[0,0,255,255]] },
  { name: 'clockwise rotation', buttons: ['顺时针 90°'], width: 400, height: 800, colors: [[0,0,255,255],[255,0,0,255],[255,255,0,255],[0,255,0,255]] },
  { name: 'vertical flip', buttons: ['垂直翻转'], width: 800, height: 400, colors: [[0,0,255,255],[255,255,0,255],[255,0,0,255],[0,255,0,255]] },
  { name: 'horizontal flip', buttons: ['水平翻转'], width: 800, height: 400, colors: [[0,255,0,255],[255,0,0,255],[255,255,0,255],[0,0,255,255]] },
  { name: 'rotation then screen horizontal flip', buttons: ['顺时针 90°','水平翻转'], width: 400, height: 800, colors: [[255,0,0,255],[0,0,255,255],[0,255,0,255],[255,255,0,255]] },
]) {
  test(`crop export preserves ${scenario.name}`, async ({ page }) => {
    await openImage(page)
    for (const name of scenario.buttons) await page.getByRole('button', { name, exact: true }).click()
    expect(await exportedPixels(page)).toEqual({ width: scenario.width, height: scenario.height, colors: scenario.colors })
  })
}

test('crop preview keeps original colors inside the selection and dims only the outside', async ({ page }) => {
  await openImage(page)
  await page.getByRole('button', { name: '1:1', exact: true }).click()
  const image = page.locator('cropper-image')
  const selection = page.locator('cropper-selection')
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await darkMode(page)
    const box = await selection.boundingBox()
    const bounds = await image.boundingBox()
    if (!box || !bounds) throw new Error('Missing crop preview')
    const screenshot = await page.screenshot({ scale: 'css', animations: 'disabled' })
    const [inside, outside] = await page.evaluate(async ({ png, box, bounds }) => {
      const preview = new Image()
      preview.src = 'data:image/png;base64,' + png
      await preview.decode()
      const canvas = document.createElement('canvas')
      canvas.width = preview.width
      canvas.height = preview.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(preview, 0, 0)
      // Sample the same red quadrant on either side of the selection, away from grid lines.
      const red = (x: number) => [...ctx.getImageData(x, box.y + box.height / 4, 1, 1).data]
      return [red(box.x + box.width / 4), red((bounds.x + box.x) / 2)]
    }, { png: screenshot.toString('base64'), box, bounds })
    expect(inside).toEqual([255, 0, 0, 255])
    expect(outside![0]).toBeLessThan(255)
  }
})

test('ratio and photo size presets, dark mode and page navigation', async ({ page }) => {
  await openImage(page)
  await page.getByRole('button', { name: '1:1', exact: true }).click()
  const square = await exportedPixels(page)
  expect(square.width).toBe(square.height)
  const sizes = page.locator('select')
  const value = await sizes.locator('option').nth(1).getAttribute('value')
  await sizes.selectOption(value!)
  const dimensions = await page.locator('input[type="number"]').evaluateAll(inputs => inputs.slice(0, 2).map(input => (input as HTMLInputElement).value))
  expect(dimensions.every(value => Number(value) > 0)).toBe(true)
  await darkMode(page)
  await expect(page.locator('#app > .dark')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/editor-dark.png', animations: 'disabled' })
  await page.getByRole('link', { name: '视频压缩', exact: true }).click()
  await expect(page).toHaveURL(/#\/video/)
  await page.getByRole('link', { name: '批量处理', exact: true }).click()
  await expect(page).toHaveURL(/#\/batch/)
  await page.getByRole('link', { name: '单图处理', exact: true }).click()
  await expect(page.getByRole('heading', { name: '图片处理 & 视频压缩' })).toBeVisible()
  await page.reload()
  await expect(page.locator('#app > .dark')).toHaveCount(1)
})

async function expectImageFits(page: Page) {
  await expect.poll(async () => page.evaluate(() => {
    const image = document.querySelector('cropper-image')!.getBoundingClientRect()
    const canvas = document.querySelector('cropper-canvas')!.getBoundingClientRect()
    return {
      centered: Math.abs(image.x + image.width / 2 - canvas.x - canvas.width / 2) < 1 &&
        Math.abs(image.y + image.height / 2 - canvas.y - canvas.height / 2) < 1,
      contained: image.x >= canvas.x - 1 && image.y >= canvas.y - 1 &&
        image.right <= canvas.right + 1 && image.bottom <= canvas.bottom + 1,
      fillsAvailableSpace: Math.min(Math.abs(image.width - canvas.width), Math.abs(image.height - canvas.height)) < 1,
    }
  })).toEqual({ centered: true, contained: true, fillsAvailableSpace: true })
}

test('dropped 4K image fits and stays centered after window resize and rotation', async ({ page }) => {
  await openImage(page, false, { width: 3840, height: 2160 }, true)
  await expectImageFits(page)
  const original = await exportedPixels(page)
  expect([original.width, original.height]).toEqual([3840, 2160])
  await page.screenshot({ path: 'test-results/editor-large-image.png', animations: 'disabled' })
  await page.getByRole('button', { name: '1:1', exact: true }).click()
  const cropped = await exportedPixels(page)
  await page.setViewportSize({ width: 1660, height: 1000 })
  await expectImageFits(page)
  await page.setViewportSize({ width: 1000, height: 650 })
  await expectImageFits(page)
  expect(await exportedPixels(page)).toEqual(cropped)
  await page.getByRole('button', { name: '顺时针 90°', exact: true }).click()
  await expectImageFits(page)
})

for (const size of [{ width: 2160, height: 3840 }, { width: 160, height: 90 }]) {
  test(`image ${size.width}x${size.height} is fitted and centered`, async ({ page }) => {
    await openImage(page, false, size)
    await expectImageFits(page)
    const output = await exportedPixels(page)
    expect([output.width, output.height]).toEqual([size.width, size.height])
  })
}


for (const [mode, exportPixels] of [['normal', exportedPixels], ['watermark only', watermarkedPixels]] as const) {
  test(`EXIF orientation preserves portrait dimensions and pixel orientation (${mode})`, async ({ page }) => {
    await openImage(page, true)
    const result = await exportPixels(page)
    expect([result.width, result.height]).toEqual([400, 800])
    const expected = [[0,0,255,255],[255,0,0,255],[255,255,0,255],[0,255,0,255]]
    result.colors.forEach((color, i) => color.forEach((channel, j) => {
      expect(Math.abs(channel - expected[i]![j]!)).toBeLessThanOrEqual(3)
    }))
  })
}

async function watermarkedPixels(page: Page) {
  await page.getByRole('button', { name: '水印', exact: true }).click()
  await page.getByRole('button', { name: '仅供参考' }).click()
  await page.getByRole('button', { name: '角落', exact: true }).click()
  await page.getByRole('switch', { name: '仅添加水印' }).check()
  const format = page.getByRole('combobox', { name: '导出格式' })
  await expect(format).toHaveValue('original')
  const jpegDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载' }).click()
  const jpegFile = await jpegDownload
  expect(jpegFile.suggestedFilename()).toBe('portrait_picpress.jpg')
  const jpeg = await readFile(await jpegFile.path())
  expect(jpeg.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  expect(jpeg.includes('Exif\0\0')).toBe(false)
  await format.selectOption('png')
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载' }).click()
  const file = await saving
  expect(file.suggestedFilename()).toBe('portrait_picpress.png')
  const png = await readFile(await file.path())
  expect(png.includes('eXIf')).toBe(false)
  return samplePixels(page, png)
}

for (const size of [{ width: 160, height: 90 }, { width: 400, height: 800 }]) {
  test(`can resize full-image crop with pointer for ${size.width}x${size.height}`, async ({ page }) => {
    await openImage(page, false, size)
    const handle = page.locator('cropper-selection cropper-handle[action="se-resize"]')
    const bounds = await handle.boundingBox()
    expect(bounds).not.toBeNull()
    await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2)
    await page.mouse.down()
    await page.mouse.move(bounds!.x - 80, bounds!.y - 60, { steps: 10 })
    await page.mouse.up()
    const output = await exportedPixels(page)
    expect(output.width).toBeLessThan(size.width)
    expect(output.height).toBeLessThan(size.height)
  })
}

test('custom pixel dimensions resize the crop and retain source pixels after viewport resize', async ({ page }) => {
  await openImage(page)
  await page.getByRole('spinbutton', { name: '宽 (px)' }).fill('100')
  await page.getByRole('spinbutton', { name: '高 (px)' }).fill('100')
  await page.getByRole('spinbutton', { name: '高 (px)' }).blur()
  let result = await exportedPixels(page)
  expect([result.width, result.height]).toEqual([100, 100])
  await page.setViewportSize({ width: 1000, height: 650 })
  await expectImageFits(page)
  result = await exportedPixels(page)
  expect([result.width, result.height]).toEqual([100, 100])
})

for (const corner of ['top-left', 'bottom-right']) {
  test(`fractional crop at ${corner} keeps every edge pixel opaque`, async ({ page }) => {
    await openImage(page, false, { width: 3000, height: 1800 })
    if (corner === 'bottom-right') {
      await page.getByRole('button', { name: '顺时针 90°', exact: true }).click()
      await page.getByRole('button', { name: '水平翻转', exact: true }).click()
    }
    await page.locator('cropper-selection').evaluate((el, corner) => {
      const canvas = document.querySelector('cropper-canvas')!.getBoundingClientRect()
      const image = document.querySelector('cropper-image')!.getBoundingClientRect()
      const w = image.width * 0.413, h = image.height * 0.427
      const x = image.left - canvas.left + (corner === 'top-left' ? -0.45 : image.width - w + 0.45)
      const y = image.top - canvas.top + (corner === 'top-left' ? -0.45 : image.height - h + 0.45)
      const selection = el as HTMLElement & { $change(x: number, y: number, w: number, h: number): void }
      selection.$change(x, y, w, h)
    }, corner)
    await exportedPixels(page, true)
  })
}

test('pixel-aligned crop preserves transparency from the source image', async ({ page }) => {
  await page.goto('/')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 161
    canvas.height = 93
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgba(255,0,0,0.5)'
    ctx.fillRect(0, 0, 80, 93)
    return canvas.toDataURL().split(',')[1]!
  })
  await page.locator('input[accept="image/*"]').setInputFiles({
    name: 'transparent.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  const result = await exportedPixels(page)
  expect(result.colors.map(pixel => pixel[3])).toEqual([128, 0, 128, 0])
})
