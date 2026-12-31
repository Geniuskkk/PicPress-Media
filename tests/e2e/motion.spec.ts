import { expect, test } from '@playwright/test'

test('photo picker keeps its arrow, supports keyboard selection and refreshes translated labels', async ({ page }) => {
  await page.goto('/#/batch')
  const sizes = page.getByRole('combobox', { name: '常用尺寸' })
  await sizes.press('Space')
  await expect(page.locator('select:open')).toHaveCount(1)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(sizes).toHaveValue('small-one-inch')
  await expect(page.getByRole('spinbutton', { name: '输出宽度 (px)' })).toHaveValue('260')

  await page.getByTestId('settings').click()
  const language = page.getByTestId('settings-language')
  await language.click()
  await page.keyboard.press('Escape')
  await expect(language).toBeFocused()
  await expect(page.getByRole('dialog')).toBeVisible()
  await language.selectOption('en')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const translated = page.getByRole('combobox', { name: 'Photo size' })
  await expect(translated.locator('selectedcontent span').first()).toHaveText('Small 1-inch photo')
  await translated.selectOption('id-card')
  for (const width of [320, 390, 960, 1440]) {
    await page.setViewportSize({ width, height: 620 })
    await translated.click()
    await expect(page.locator('select:open')).toHaveCount(1)
    const field = await translated.evaluate(select => {
      const trigger = select.getBoundingClientRect()
      const label = select.querySelector('selectedcontent')!.getBoundingClientRect()
      const active = select.querySelector(':checked')!.getBoundingClientRect()
      return {
        inset: trigger.right - label.right,
        picker: getComputedStyle(select, '::picker(select)').appearance,
        fits: active.left > 0 && active.right < innerWidth && active.top > 0 && active.bottom < innerHeight,
      }
    })
    expect(field.inset).toBeGreaterThanOrEqual(28)
    expect(field.picker).toBe('base-select')
    expect(field.fits).toBe(true)
    await page.keyboard.press('Escape')
    await expect(translated).toHaveValue('id-card')
  }
})

test('reduced motion stops continuous loading and menu transitions without blocking feedback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await page.goto('/#/batch')
  const sizes = page.getByRole('combobox', { name: '常用尺寸' })
  await sizes.click()
  expect(await sizes.evaluate(select => ['::picker-icon', '::picker(select)'].map(
    part => getComputedStyle(select, part).transitionDuration,
  ))).toEqual(['0s', '0s'])
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: '视频压缩' }).click()
  await page.route('**/api/video/inputs', () => {})
  await page.locator('input[accept="video/*"]').setInputFiles({
    name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('mock'),
  })
  const spinner = page.locator('.animate-spin')
  await expect(spinner).toBeVisible()
  await expect(spinner).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: '取消' }).click()
  await expect(spinner).toHaveCount(0)
})

test('rapid route changes leave a single active input and no stale view', async ({ page }) => {
  await page.goto('/')
  await page.locator('nav').evaluate(async nav => {
    for (const path of ['/batch', '/video', '/', '/batch']) {
      nav.querySelector<HTMLAnchorElement>(`a[href$="#${path}"]`)!.click()
      await new Promise(requestAnimationFrame)
    }
  })
  await expect(page).toHaveURL(/#\/batch$/)
  await expect(page.locator('input[webkitdirectory]')).toHaveCount(1)
  await expect(page.getByRole('combobox', { name: '展示方式' })).toBeEnabled()
})

test('selecting thumbnails keeps the grid anchored on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addInitScript(() => localStorage.setItem('language', 'en'))
  await page.goto('/#/batch')
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4WQAAAAASUVORK5CYII=', 'base64')
  await page.locator('input[accept="image/*"]').setInputFiles(['one.png', 'two.png'].map(name => ({
    name, mimeType: 'image/png', buffer: pixel,
  })))
  const first = page.getByRole('button', { name: 'one.png', exact: true })
  const before = await first.boundingBox()
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  expect(await first.boundingBox()).toEqual(before)
  await page.getByRole('button', { name: 'Select all', exact: true }).click()
  await expect(page.getByRole('button', { name: 'two.png', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await first.boundingBox()).toEqual(before)
})
