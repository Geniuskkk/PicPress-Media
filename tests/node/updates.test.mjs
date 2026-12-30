import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { installerExtension, newer, parseRelease, releaseNotes, downloadInstaller, verifyInstaller, IntegrityError } from '../../electron/main/releases.ts'

const bytes = Buffer.from('installer fixture')
const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex')
const names = ['PicPress.Media-2.2.1-arm64.dmg', 'PicPress.Media-2.2.1.Setup.exe', 'picpress-media_2.2.1_amd64.deb', 'picpress-media-2.2.1-1.x86_64.rpm']
const assets = names.map(name => ({ name, size: bytes.length, digest }))
const data = { tag_name: 'v2.2.1', assets, body: 'release body', prerelease: false, draft: false }

test('stable releases use numeric comparison and only verified platform assets', () => {
  assert(newer('2.10.0', '2.9.9'))
  assert(!newer('2.2.1', '2.2.1'))
  assert(!newer('2.2.1', '2.3.0'))
  for (const invalid of [{ prerelease: true }, { draft: true }, { tag_name: 'v2.3.0-beta' }, { tag_name: 'bad' }]) {
    assert.throws(() => parseRelease({ ...data, ...invalid }, 'exe'))
  }
  const targets = [['darwin', 'arm64'], ['win32', 'x64'], ['linux', 'x64', 'ID_LIKE="ubuntu debian"'], ['linux', 'x64', 'ID=fedora']]
  targets.forEach((target, index) => assert.deepEqual(parseRelease(data, installerExtension(...target)).asset, assets[index]))
  for (const target of [['darwin', 'x64'], ['linux', 'arm64'], ['linux', 'x64', 'ID=other']]) {
    assert.equal(parseRelease(data, installerExtension(...target)).asset, undefined)
  }
  for (const invalid of [{ digest: null }, { name: '../' + names[0] }, { size: 0 }]) {
    assert.equal(parseRelease({ ...data, assets: [{ ...assets[0], ...invalid }] }, 'dmg').asset, undefined)
  }
})

test('localized notes use versioned files and fall back to release body', async t => {
  const release = parseRelease(data)
  t.mock.method(globalThis, 'fetch', async url => new Response(url))
  assert.match(await releaseNotes(release, 'zh-CN'), /v2.2.1\/release-notes\/2.2.1\/zh-CN.md$/)
  assert.match(await releaseNotes(release, 'en'), /\/en.md$/)
  fetch.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  assert.equal(await releaseNotes(release, 'en'), data.body)
})

test('verify before saving, detect changes before opening, and clean partial files on cancel or corruption', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'picpress-update-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, names[0])
  const asset = assets[0]
  const controller = new AbortController()
  let received = 0
  const download = () => downloadInstaller('2.2.1', asset, path, controller.signal, n => { received = n })
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  await download()
  assert.equal(received, bytes.length)
  await verifyInstaller(path, asset)
  await writeFile(path, 'changed')
  await assert.rejects(verifyInstaller(path, asset), IntegrityError)
  fetch.mock.mockImplementation(async () => new Response(Buffer.alloc(bytes.length)))
  await assert.rejects(download(), IntegrityError)
  fetch.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(stream) { stream.enqueue(bytes.subarray(0, 3)); setTimeout(() => controller.abort(), 30) },
  })))
  await assert.rejects(download(), { name: 'AbortError' })
  assert.equal(await readFile(path, 'utf8'), 'changed')
  assert.deepEqual(await readdir(dir), [names[0]])
})
