import { darkMode, language } from './preferences'
import { test, expect } from '@playwright/test'
import { inputID, jobID, mockVideoInput, outputMediaID, videoInfo } from './video-fixtures'
import type { VideoParams } from '../../shared/video'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await language(page, 'en')
  await mockVideoInput(page)
})
async function openVideo(page: import('@playwright/test').Page) {
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('mock') })
  await expect(page.getByRole('button', { name: 'Compress video', exact: true })).toBeEnabled()
}

test('modes, proportional dimensions, down-conversion and saved settings survive navigation', async ({ page }) => {
  await openVideo(page)
  await expect(page.getByText('1920 × 1080', { exact: true })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Quality' })).toHaveAttribute('aria-valuenow', '72')
  await page.getByLabel('Compression mode', { exact: true }).selectOption('bitrate')
  await page.getByLabel('Video average bitrate (Mbps)', { exact: true }).fill('1.5')
  await expect(page.getByText('Estimated size: about 4.07 MB')).toBeVisible()
  await page.getByLabel('Output resolution', { exact: true }).selectOption('720')
  await page.getByLabel('Output frame rate', { exact: true }).selectOption('24')
  await expect(page.getByLabel('Output frame rate').locator('option[value="30"]')).toHaveCount(0)
  await page.getByLabel('Encoding speed', { exact: true }).selectOption('fast')
  await page.getByRole('link', { name: 'Image', exact: true }).click()
  await page.getByRole('link', { name: 'Video', exact: true }).click()
  await expect(page.getByLabel('Output resolution', { exact: true })).toHaveValue('720')
  await expect(page.getByLabel('Video average bitrate (Mbps)')).toHaveValue('1.5')
  await page.getByRole('button', { name: 'Replace video', exact: true }).click({ trial: true })
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'next.mp4', mimeType: 'video/mp4', buffer: Buffer.from('next') })
  await expect(page.getByLabel('Output resolution', { exact: true })).toHaveValue('original')
  await expect(page.getByLabel('Output frame rate', { exact: true })).toHaveValue('0')
  await expect(page.getByLabel('Video average bitrate (Mbps)')).toHaveValue('1.5')
  await page.getByRole('button', { name: 'Restore defaults', exact: true }).click()
  await expect(page.getByLabel('Compression mode', { exact: true })).toHaveValue('quality')
})

test('real task states lock settings, survive route changes and retain result format snapshots', async ({ page }) => {
  await openVideo(page)
  let params: VideoParams
  let polls = 0
  let cancelled = false
  await page.route('**/api/video/jobs', async route => {
    params = route.request().postDataJSON().params
    await route.fulfill({ json: { id: jobID, inputId: inputID, state: 'running', stage: 'encoding', progress: 0, elapsed: 0, attempt: 1, params } })
  })
  await page.route(`**/api/video/jobs/${jobID}`, async route => {
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 })
    polls++
    const done = polls > 2
    await route.fulfill({ json: { id: jobID, inputId: inputID, state: cancelled ? 'cancelled' : done ? 'done' : 'running', stage: cancelled ? 'cancelled' : done ? 'done' : 'encoding', progress: done ? 100 : 37, elapsed: polls, attempt: 1, params, ...(done ? { result: { info: { ...videoInfo, size: 2_000_000 }, name: 'clip_picpress.mp4', previewUrl: `/api/video/media/${outputMediaID}`, targetBytes: 0, metTarget: true } } : {}) } })
  })
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByLabel('Compression mode', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Replace video', exact: true })).toBeDisabled()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '37')
  await page.getByRole('link', { name: 'Image', exact: true }).click()
  await page.getByRole('link', { name: 'Video', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save video', exact: true })).toBeEnabled()
  await expect(page.getByText('60.0% smaller')).toBeVisible()
  await page.getByLabel('Output format', { exact: true }).selectOption('webm')
  await expect(page.getByText('Settings changed.', { exact: false })).toBeVisible()
  await expect(page.getByText('MP4 · 2.00 MB')).toBeVisible()
  // A cancelled new job must not discard the previous successful result.
  polls = 0
  await page.route(`**/api/video/jobs/${jobID}/cancel`, route => { cancelled = true; return route.fulfill({ status: 204 }) })
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText('Task cancelled', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save video', exact: true })).toBeEnabled()
})

test('target misses, tracks and HDR are explicit, with supported preview failures still processable', async ({ page }) => {
  await mockVideoInput(page, { ...videoInfo, audio: [...videoInfo.audio, { ...videoInfo.audio[0]!, index: 2, language: 'zho', default: false }], subtitleCount: 1, hdr: 'pq' })
  await openVideo(page)
  await expect(page.getByText('Preview is unavailable for this format')).toBeVisible()
  await expect(page.getByText('This HDR video will be converted', { exact: false })).toBeVisible()
  await expect(page.getByText('Found 2 audio tracks and 1 subtitle tracks.', { exact: false })).toBeVisible()
  await page.getByLabel('Audio track', { exact: true }).selectOption('2')
  await page.getByLabel('Compression mode', { exact: true }).selectOption('size')
  await page.getByLabel('Target size (MB)', { exact: true }).fill('1')
  let params: VideoParams
  await page.route('**/api/video/jobs', async route => { params = route.request().postDataJSON().params; expect(params.audioTrack).toBe(2); await route.fulfill({ json: { id: jobID, inputId: inputID, state: 'running', stage: 'retrying', progress: 0, elapsed: 0, attempt: 3, params } }) })
  await page.route(`**/api/video/jobs/${jobID}`, route => route.fulfill({ json: { id: jobID, inputId: inputID, state: 'done', stage: 'done', progress: 100, elapsed: 9, attempt: 3, params, result: { info: { ...videoInfo, size: 1_200_000 }, previewUrl: `/api/video/media/${outputMediaID}`, name: 'clip_picpress.mp4', targetBytes: 1_000_000, metTarget: false } } }))
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByText('Target not met:', { exact: false })).toContainText('actual 1.20 MB')
  await expect(page.getByRole('button', { name: 'Save video', exact: true })).toBeEnabled()
  await page.screenshot({ path: 'test-results/video-controls-en.png', animations: 'disabled' })
  await darkMode(page)
  await language(page, 'zh-CN')
  await expect(page.getByText('未达到目标体积', { exact: false })).toBeVisible()
  await page.screenshot({ path: 'test-results/video-controls-zh-dark.png', animations: 'disabled' })
})

test('10 GB input boundary is checked before transfer and unsupported HDR is blocked', async ({ page }) => {
  await page.goto('/#/video')
  await page.evaluate(async () => {
    const { useVideoStore } = await import('/src/features/video/videoStore.ts')
    const file = new File(['x'], 'large.mp4', { type: 'video/mp4' })
    Object.defineProperty(file, 'size', { value: 10_000_000_001 })
    await useVideoStore().loadFile(file)
  })
  await expect(page.getByRole('alert')).toContainText('10 GB')
  await mockVideoInput(page, { ...videoInfo, hdr: 'dolby-vision' })
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'dv.mp4', mimeType: 'video/mp4', buffer: Buffer.from('mock') })
  await expect(page.getByRole('alert')).toContainText('Dolby Vision')
  await expect(page.getByRole('button', { name: 'Compress video', exact: true })).toBeDisabled()
})

test('replacing a video updates the collapsed original FPS and its option', async ({ page }) => {
  await openVideo(page)
  const fps = page.locator('#video-fps')
  await expect(fps.locator('selectedcontent')).toContainText('29.97 fps')
  await mockVideoInput(page, { ...videoInfo, fps: 59.94, frameRate: '60000/1001' })
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'next.mp4', mimeType: 'video/mp4', buffer: Buffer.from('next') })
  await expect(fps.locator('option:checked')).toContainText('59.94 fps')
  await expect(fps.locator('selectedcontent')).toContainText('59.94 fps')
  await expect(fps).toHaveValue('0')
})

test('MOV is available after reopening and stays selected for the next input', async ({ page }) => {
  await openVideo(page)
  const format = page.getByLabel('Output format', { exact: true })
  await format.selectOption('webm')
  await expect(page.getByText('VP9 + Opus', { exact: true })).toBeVisible()
  await format.selectOption('mov')
  await expect(page.getByText('H.264 + AAC', { exact: true })).toBeVisible()
  await page.goto('/')
  await page.reload()
  await openVideo(page)
  await expect(format).toHaveValue('mov')
})
