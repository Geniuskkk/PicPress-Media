import { packagedMediaTools } from '../../shared/media-tools.mjs'
import { verifyMediaTools } from '../../scripts/media-tools.mjs'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const packageDir = resolve(process.argv[2] ?? `out/PicPress Media-${process.platform}-${process.arch}`)
const resources = process.platform === 'darwin'
  ? join(packageDir, 'PicPress Media.app/Contents/Resources') : join(packageDir, 'resources')
const ext = process.platform === 'win32' ? '.exe' : ''
const sidecar = join(resources, 'bin', `picpress${ext}`)
const { ffmpeg, ffprobe } = packagedMediaTools(resources)
assert.ok(existsSync(sidecar), 'Missing packaged sidecar')
verifyMediaTools(resources, process.platform, process.arch)
// Snapshot the previous verified macOS release's supported inputs. No external
// binary is needed to verify that a new build still covers these codecs.
if (process.platform === 'darwin') {
  const baseline = JSON.parse(readFileSync(new URL('./fixtures/macos-inputs.json', import.meta.url), 'utf8'))
  for (const [option, original] of Object.entries(baseline)) {
    const text = execFileSync(ffmpeg, ['-hide_banner', option], { encoding: 'utf8', timeout: 15000 })
    const packaged = new Set([...text.matchAll(/^ D\S* +([^=\s]+)/gm)].map(match => match[1]))
    assert.deepEqual(original.filter(id => !packaged.has(id)), [], 'Lost FFmpeg input support: ' + option)
    console.log(`Retained ${original.length} reference ${option.slice(1)}`)
  }
}
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const { port } = reservation.address()
await new Promise(resolve => reservation.close(resolve))
const scratch = mkdtempSync(join(tmpdir(), 'picpress-smoke-'))
const child = spawn(sidecar, [], { env: {
  ...process.env, PORT: String(port), FFMPEG_PATH: ffmpeg, FFPROBE_PATH: ffprobe,
  ...(process.platform !== 'linux' ? {
    VIPSHOME: join(resources, 'bin'), LIBHEIF_PLUGIN_PATH: join(resources, 'bin/lib/libheif'),
  } : {}),
} })
let logs = ''
child.stdout.on('data', data => { logs += data })
child.stderr.on('data', data => { logs += data })
let spawnError
child.on('error', error => { spawnError = error })
const base = `http://127.0.0.1:${port}`
const run = (args) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args], { timeout: 30000 })
const probe = (path) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', path], { encoding: 'utf8' }))
try {
  let ready = false
  for (let attempt = 0; attempt < 50; attempt++) {
    if (spawnError) throw spawnError
    if (child.exitCode !== null) throw new Error(`Sidecar exited: ${logs}`)
    try { ready = (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) })).ok } catch {}
    if (ready) break
    await delay(200)
  }
  assert.ok(ready, `Sidecar failed health check: ${logs}`)
  const input = join(scratch, 'input.png')
  run(['-f', 'lavfi', '-i', 'color=c=red:s=96x64', '-frames:v', '1', input])
  for (const format of ['png', 'jpg', 'webp', 'avif']) {
    const form = new FormData()
    form.set('file', new Blob([readFileSync(input)], { type: 'image/png' }), 'input.png')
    form.set('format', format); form.set('output_width', '48'); form.set('output_height', '32')
    const response = await fetch(`${base}/api/process`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) })
    assert.equal(response.status, 200, `${format}: ${await response.clone().text()}`)
    const output = join(scratch, `output.${format}`)
    const encoded = Buffer.from(await response.arrayBuffer())
    writeFileSync(output, encoded)
    let decoded = output
    if (format === 'avif') {
      // Decode with the bundled ffmpeg, then inspect the PNG size.
      assert.equal(encoded.subarray(4, 12).toString(), 'ftypavif')
      decoded = join(scratch, 'decoded-avif.png')
      run(['-i', output, '-frames:v', '1', decoded])
    }
    const stream = probe(decoded).streams[0]
    assert.equal(stream.width, 48); assert.equal(stream.height, 32)
  }
  async function transcode(video, format, mime) {
    const form = new FormData()
    form.set('file', new Blob([readFileSync(video)], { type: mime }), basename(video))
    form.set('format', format)
    const response = await fetch(`${base}/api/video/process`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw new Error(await response.text())
    assert.equal(response.headers.get('content-type'), format === 'mov' ? 'video/quicktime' : 'video/' + format)
    const output = join(scratch, `output.${format}`)
    writeFileSync(output, Buffer.from(await response.arrayBuffer()))
    return probe(output).streams
  }

  for (const [format, transfer] of [['mp4', 'smpte2084'], ['mov', 'smpte2084'], ['webm', 'arib-std-b67']]) {
    const video = join(scratch, 'input.mkv')
    run(['-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=10', '-f', 'lavfi', '-i', 'sine=sample_rate=48000',
      '-t', '0.5', '-c:v', 'ffv1', '-vf', `format=yuv420p10le,setparams=color_primaries=bt2020:colorspace=bt2020nc:color_trc=${transfer}`,
      '-c:a', 'aac', video])
    assert.equal(probe(video).streams[0].color_transfer, transfer)
    const [picture, sound] = await transcode(video, format, 'video/x-matroska')
    assert.equal(picture.codec_name, format === 'webm' ? 'vp9' : 'h264')
    assert.equal(picture.color_transfer, 'bt709')
    assert.equal(picture.color_primaries, 'bt709')
    assert.equal(sound.codec_name, format === 'webm' ? 'opus' : 'aac')
  }
  // Decode the VP9/Opus output and a HEVC clip from an independent encoder.
  const [picture, sound] = await transcode(join(scratch, 'output.webm'), 'mp4', 'video/webm')
  assert.equal(picture.codec_name, 'h264')
  assert.equal(sound.codec_name, 'aac')
  // Synthetic 128x96 testsrc2 encoded with libx265. The app only needs a decoder.
  const hevc = resolve('tests/smoke/fixtures/hevc.mp4')
  assert.equal(probe(hevc).streams[0].codec_name, 'hevc')
  assert.equal((await transcode(hevc, 'mov', 'video/mp4'))[0].codec_name, 'h264')
  assert.equal(readFileSync(join(scratch, 'output.mov')).toString('ascii', 4, 12), 'ftypqt  ')
  console.log('Packaged health, PNG/JPG/WebP/AVIF resize, PQ/HLG to SDR, MP4/MOV with AAC and WebM/Opus encoding passed.')
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit')
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await exited
    clearTimeout(timer)
  }
  rmSync(scratch, { recursive: true, force: true })
}
