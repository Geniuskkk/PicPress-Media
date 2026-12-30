import { expect, test } from '@playwright/test'
import { darkMode, language } from './preferences'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4WQAAAAASUVORK5CYII=', 'base64')

test('batch settings stay aligned and selection stays visible at desktop window sizes', async ({ page }) => {
  await page.goto('/#/batch')
  await expect(page.getByRole('heading', { name: '拖入图片或文件夹' })).toBeVisible()
  await expect(page.getByText('共 0 张')).toHaveCount(0)
  await page.locator('input[accept="image/*"]').setInputFiles(['one.png', 'two.png'].map(name => ({
    name, mimeType: 'image/png', buffer: pixel,
  })))
  await page.getByRole('combobox', { name: '展示方式' }).selectOption('folders')
  const first = page.getByRole('button', { name: 'one.png', exact: true })
  await first.press('Space')
  for (const locale of ['zh-CN', 'en'] as const) {
    if (locale === 'en') {
      await language(page, locale)
      await darkMode(page)
    }
    const panel = page.getByRole('complementary', { name: locale === 'en' ? 'Output settings' : '输出设置' })
    for (const [width, height] of [[960, 600], [1280, 800], [1440, 900]] as const) {
      await page.setViewportSize({ width, height })
      await expect(first).toHaveAttribute('aria-pressed', 'true')
      await expect(first.getByText('one.png')).toBeInViewport()
      await expect(panel.getByRole('button')).toBeInViewport({ ratio: 1 })
      expect(await page.locator('main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
      const rects = await panel.locator('select, input[type=number]').evaluateAll(nodes =>
        nodes.map(node => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return { x, y, width, height }
        }))
      expect(rects).toHaveLength(6)
      for (let i = 0; i < 6; i += 2) {
        expect(rects[i].y).toBe(rects[i + 1].y)
        expect(rects[i].height).toBe(36)
        expect(rects[i + 1].height).toBe(36)
        expect(rects[i].x).toBe(rects[0].x)
        expect(rects[i + 1].x).toBe(rects[1].x)
        expect(rects[i + 1].x + rects[i + 1].width).toBeLessThanOrEqual(width)
      }
    }
  }
})

test('size presets and the quality switch preserve request parameters', async ({ page }) => {
  await page.goto('/#/batch')
  const preset = page.getByRole('combobox', { name: '常用尺寸' })
  await preset.selectOption('one-inch')
  await expect(page.getByRole('spinbutton', { name: '输出宽度 (px)' })).toHaveValue('295')
  await expect(page.getByRole('spinbutton', { name: '输出高度 (px)' })).toHaveValue('413')
  const limit = page.getByRole('switch', { name: '限制目标体积' })
  const size = page.getByRole('spinbutton', { name: /目标体积/ })
  const slider = page.getByRole('slider')
  await expect(limit).toBeChecked()
  await size.fill('512')
  await limit.uncheck()
  await slider.press('End')
  await slider.press('ArrowLeft')
  await limit.check()
  await expect(size).toHaveValue('512')
  await expect(page.getByText('自动 · 上限 99%')).toBeVisible()
  await size.fill('0')
  await size.press('Tab')
  await expect(limit).not.toBeChecked()
  await expect(slider).toHaveAttribute('aria-valuenow', '99')
  await page.locator('input[accept="image/*"]').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: pixel })
  await page.route('**/api/process', route => route.fulfill({ status: 200, contentType: 'image/jpeg', body: pixel }))
  const request = page.waitForRequest('**/api/process')
  await page.getByRole('button', { name: '处理全部 1 张' }).click()
  const sent = await request
  const form = await new Response(sent.postDataBuffer(), { headers: sent.headers() }).formData()
  expect(form.get('max_size_kb')).toBe('0')
  expect(form.get('quality')).toBe('99')
  expect(form.get('output_width')).toBe('295')
  expect(form.get('output_height')).toBe('413')
})
