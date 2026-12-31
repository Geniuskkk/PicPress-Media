import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 960, height: 600 } })

for (const locale of ['zh-CN', 'en-US']) {
  test.describe(locale, () => {
    test.use({ locale })
    test('home fits the smallest desktop window and supports keyboard import', async ({ page }) => {
      await page.goto('/')
      const home = page.getByRole('main')
      await expect(home).toBeVisible()
      await expect(home).toBeInViewport({ ratio: 1 })
      const zone = home.getByRole('button', { name: /拖拽图片到此处|Drop images here/ })
      const picker = page.waitForEvent('filechooser')
      await zone.press('Enter')
      const input = (await picker).element()
      expect(await input.getAttribute('accept')).toBe('image/*')
    })
  })
}

test('pasting an image on the home page opens the editor without focusing the drop zone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!)))
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([blob], 'clipboard.png', { type: 'image/png' }))
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  })
  await expect(page.getByRole('button', { name: '立即处理' })).toBeEnabled()
})

test('header links cannot be dragged out as file URLs and still navigate', async ({ page }) => {
  await page.goto('/')
  const links = page.locator('nav a')
  expect(await links.count()).toBeGreaterThanOrEqual(4)
  expect(await links.evaluateAll(nodes => nodes.some(node => (node as HTMLAnchorElement).draggable))).toBe(false)
  await page.getByRole('link', { name: '批量处理', exact: true }).click()
  await expect(page).toHaveURL(/#\/batch$/)
})
