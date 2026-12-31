import { expect, test, type Route } from '@playwright/test'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4WQAAAAASUVORK5CYII=', 'base64')

test('batch keeps four requests active, replaces finished work and retries only failures', async ({ page }) => {
  await page.goto('/#/batch')
  const files = Array.from({ length: 6 }, (_, i) => ({ name: `photo-${i}.png`, mimeType: 'image/png', buffer: pixel }))
  await page.locator('input[accept="image/*"]').setInputFiles(files)

  // Hold responses so the test controls completion order without timing assumptions.
  const requests: Route[] = []
  await page.route('**/api/process', route => { requests.push(route) })
  const succeed = (route: Route) => route.fulfill({ contentType: 'image/jpeg', body: pixel })
  const active = page.getByRole('main').getByText('处理中...', { exact: true })
  const download = page.getByRole('button', { name: '全部下载 ZIP' })
  await page.getByRole('button', { name: '处理全部 6 张' }).click()
  await expect(active).toHaveCount(4)
  await expect.poll(() => requests.length).toBe(4)

  await requests[2].fulfill({ status: 500 })
  await expect.poll(() => requests.length).toBe(5)
  await expect(active).toHaveCount(4)
  await succeed(requests[4])
  await expect.poll(() => requests.length).toBe(6)
  await expect(active).toHaveCount(4)
  await expect(download).toBeDisabled()
  await Promise.all([requests[0], requests[1], requests[3], requests[5]].map(succeed))
  await expect(download).toBeEnabled()

  await page.getByRole('button', { name: '处理全部 1 张' }).click()
  await expect.poll(() => requests.length).toBe(7)
  const names = await Promise.all(requests.map(async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: request.headers() }).formData()
    return (form.get('file') as File).name
  }))
  expect(names.slice(0, 6).sort()).toEqual(files.map(file => file.name))
  expect(names[6]).toBe(names[2])
  await succeed(requests[6])
  await expect(page.getByRole('button', { name: '处理完成' })).toBeDisabled()
})
