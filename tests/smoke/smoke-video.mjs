// Real Electron + sidecar + ffmpeg integration. Does not require a packaged app.
import { developmentMediaTools, packagedMediaTools } from '../../shared/media-tools.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, open, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { build, createServer } from 'vite'
import { _electron as electron, expect } from '@playwright/test'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const scratch = await mkdtemp(join(tmpdir(), 'picpress-video-smoke-'))
const packageArg = process.argv.indexOf('--package-dir')
const packageDir = packageArg < 0 ? null : resolve(process.argv[packageArg + 1])
const mac = process.platform === 'darwin'
const { ffmpeg, ffprobe } = packageDir
  ? packagedMediaTools(join(packageDir, mac ? 'PicPress Media.app/Contents/Resources' : 'resources'))
  : developmentMediaTools(root)
const fixture = join(scratch, 'clip.mp4')
const saved = join(scratch, 'saved.mov')
const probe = file => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', file], { encoding: 'utf8' }))
const fileMode = process.argv.includes('--file')
const define = { MAIN_WINDOW_VITE_DEV_SERVER_URL: fileMode ? 'undefined' : JSON.stringify('http://127.0.0.1:5189'), MAIN_WINDOW_VITE_NAME: JSON.stringify('main_window') }
let app
let server
let port
try {
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '8', '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-movflags', '+faststart', fixture], { timeout: 30000 })
  if (!packageDir) {
    await build({ configFile: join(root, 'config/vite.main.config.ts'), define, build: { outDir: join(root, '.vite/build'), emptyOutDir: false } })
    await build({ configFile: join(root, 'config/vite.preload.config.ts'), build: { outDir: join(root, '.vite/build'), emptyOutDir: false, lib: { entry: join(root, 'electron/preload/index.ts'), formats: ['cjs'], fileName: () => 'preload.cjs' } } })
    if (fileMode) await build({ configFile: join(root, 'config/vite.renderer.config.ts') })
    if (!fileMode) server = await createServer({ configFile: join(root, 'config/vite.renderer.config.ts'), server: { host: '127.0.0.1', port: 5189, strictPort: true } })
    await server?.listen()
  }
  const profile = `--user-data-dir=${join(scratch, 'profile')}`
  const launch = packageDir ? {
    executablePath: join(packageDir, mac ? 'PicPress Media.app/Contents/MacOS/picpress-media'
      : process.platform === 'win32' ? 'picpress-media.exe' : 'picpress-media'),
    args: [profile],
  } : { args: [root, profile] }
  app = await electron.launch({ ...launch, timeout: 30000 })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(() => { localStorage.setItem('language', 'en') })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Image & Video Tools' })).toBeVisible()
  const bridge = await page.evaluate(() => ({ port: window.electronAPI.apiPort, token: window.electronAPI.apiToken }))
  port = bridge.port
  assert.equal(bridge.token.length, 64)
  let uploads = 0
  page.on('request', request => { if (request.url().endsWith('/api/video/inputs')) uploads++ })
  await page.locator('input[accept="video/*"]').setInputFiles(fixture)
  await expect(page.getByRole('button', { name: 'Compress video', exact: true })).toBeEnabled({ timeout: 15000 })
  assert.equal(uploads, 0, 'Desktop input must use a controlled file reference')
  await expect(page.getByText('1280 × 720', { exact: true })).toBeVisible()
  await page.getByLabel('Compression mode', { exact: true }).selectOption('bitrate')
  await page.getByLabel('Video average bitrate (Mbps)', { exact: true }).fill('0.5')
  await page.getByLabel('Output resolution', { exact: true }).selectOption('480')
  await page.getByLabel('Output frame rate', { exact: true }).selectOption('24')
  await page.getByLabel('Output format', { exact: true }).selectOption('mov')
  await page.getByLabel('Encoding speed', { exact: true }).selectOption('fast')
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save video', exact: true })).toBeEnabled({ timeout: 30000 })
  await expect(page.locator('video')).toBeVisible()
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  await page.screenshot({ path: join(root, 'test-results/video-desktop-result.png'), animations: 'disabled' })
  await page.getByLabel('Output format', { exact: true }).selectOption('webm')
  await expect(page.getByText('Settings changed.', { exact: false })).toBeVisible()
  await app.evaluate(({ dialog }, saved) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: saved }) }, saved)
  await page.getByRole('button', { name: 'Save video', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Show in folder', exact: true })).toBeVisible({ timeout: 10000 })
  const encoded = probe(saved).streams.find(stream => stream.codec_type === 'video')
  assert.equal(encoded.codec_name, 'h264', 'Saved result must keep its encoding snapshot')
  assert.equal(encoded.avg_frame_rate, '24/1')
  assert.ok(encoded.width <= 854 && encoded.height <= 480)
  const savedBefore = await readFile(saved)
  assert.equal(savedBefore.toString('ascii', 4, 12), 'ftypqt  ', 'Saved MOV must use the QuickTime container')

  const cancelledSave = join(scratch, 'cancelled-save.mov')
  await app.evaluate(({ dialog }, destination) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination })
    globalThis.originalVideoFetch = globalThis.fetch
    globalThis.fetch = async (...args) => {
      const response = await globalThis.originalVideoFetch(...args)
      if (!String(args[0]).endsWith('/file')) return response
      const reader = response.body.getReader()
      const body = new ReadableStream({ async pull(controller) {
        await new Promise(resolve => setTimeout(resolve, 200))
        try { const chunk = await reader.read(); if (chunk.done) controller.close(); else controller.enqueue(chunk.value) }
        catch (error) { controller.error(error) }
      } })
      return new Response(body, { headers: response.headers, status: response.status })
    }
  }, cancelledSave)
  await page.getByRole('button', { name: 'Save video', exact: true }).click()
  await expect(page.getByText('Saving video…', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText('Saving video…', { exact: true })).not.toBeVisible()
  await assert.rejects(stat(cancelledSave))
  assert.equal((await readdir(scratch)).some(name => name.endsWith('.part')), false)
  await app.evaluate(() => { globalThis.fetch = globalThis.originalVideoFetch })

  // Reject source replacement even if a caller chooses it in the native dialog.
  const sourceBefore = await readFile(fixture)
  await app.evaluate(({ dialog }, source) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: source }) }, fixture)
  await page.getByRole('button', { name: 'Save video', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('overwrite a source video')
  assert.deepEqual(await readFile(fixture), sourceBefore)

  await page.getByLabel('Output format', { exact: true }).selectOption('mp4')
  await page.getByLabel('Compression mode', { exact: true }).selectOption('size')
  await page.getByLabel('Target size (MB)', { exact: true }).fill('0.001')
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByText('Target not met:', { exact: false })).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('button', { name: 'Save video', exact: true })).toBeEnabled()

  // Sparse files exercise the actual desktop bridge boundary without allocating 10 GB RAM.
  const sparse = join(scratch, 'large.mp4')
  const handle = await open(sparse, 'w')
  await handle.write(await readFile(fixture))
  await handle.truncate(10_000_000_000)
  await handle.close()
  await page.locator('input[accept="video/*"]').setInputFiles(sparse)
  await expect(page.getByText('10.00 GB', { exact: true })).toBeVisible({ timeout: 15000 })
  const tooLarge = join(scratch, 'over-limit.mp4')
  const large = await open(tooLarge, 'w'); await large.truncate(10_000_000_001); await large.close()
  await page.locator('input[accept="video/*"]').setInputFiles(tooLarge)
  await expect(page.getByRole('alert')).toContainText('10 GB limit')
  assert.equal(uploads, 0)

  await page.locator('input[accept="video/*"]').setInputFiles(fixture)
  await expect(page.getByText('1280 × 720', { exact: true })).toBeVisible()
  await page.getByLabel('Compression mode', { exact: true }).selectOption('quality')
  await page.getByLabel('Encoding speed', { exact: true }).selectOption('slow')
  await page.getByRole('button', { name: 'Compress video', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  await app.evaluate(({ app, dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }); app.quit() })
  await delay(200)
  assert.ok((await fetch(`http://127.0.0.1:${port}/api/health`)).ok, 'Keep working must veto quit')
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }) })
  await app.close(); app = null
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) }))
  assert.deepEqual(await readFile(saved), savedBefore, 'Quitting must preserve saved output')
  assert.equal((await readdir(scratch)).some(name => name.endsWith('.part')), false)
  await assert.rejects(stat(join(scratch, 'profile/video-work/session')))
  console.log('Desktop controlled input, actual encoding/Range preview, save snapshots/source protection, 10 GB boundary, target misses, quit confirmation and cleanup passed.')
} finally {
  await app?.close().catch(() => {})
  await server?.close()
  await rm(scratch, { recursive: true, force: true })
}
