import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { test } from 'node:test'
import config from '../../forge.config.ts'
import { listrMake } from '../../node_modules/@electron-forge/core/dist/api/make.js'

const workflow = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8')

test('macOS FFmpeg cache follows the recipe and codec inputs and rejects incomplete restores',
  { skip: process.platform !== 'darwin' }, t => {
    const cwd = mkdtempSync(resolve(tmpdir(), 'picpress-cache-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const script = resolve(cwd, 'build.sh')
    const recipe = readFileSync('scripts/build-ffmpeg-mac.sh', 'utf8')
    const source = resolve(cwd, 'ffmpeg-source.sh')
    const pins = readFileSync('scripts/ffmpeg-source.sh', 'utf8')
    writeFileSync(source, pins)
    writeFileSync(script, recipe)
    // CI runs these tests before installing Homebrew packages. Never download in a unit test.
    writeFileSync(resolve(cwd, 'brew'), '#!/bin/bash\npwd\n', { mode: 0o755 })
    writeFileSync(resolve(cwd, 'curl'), '#!/bin/bash\necho "source download requested" >&2\nexit 1\n', { mode: 0o755 })
    for (const lib of ['x264/libx264', 'libvpx/libvpx', 'opus/libopus', 'zimg/libzimg',
      'zvbi/libzvbi', 'xz/liblzma', 'gettext/libintl', 'libpng/libpng', 'dav1d/libdav1d']) {
      const [pkg, name] = lib.split('/')
      const dir = resolve(cwd, 'opt', pkg, 'lib')
      mkdirSync(dir, { recursive: true })
      writeFileSync(resolve(dir, name + (pkg === 'dav1d' ? '.dylib' : '.a')), 'first build')
    }
    const run = (arg, env = {}) => execFileSync('bash', [script, arg], {
      cwd, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, PATH: cwd + ':' + process.env.PATH, ...env },
    }).trim()
    const key = run('--cache-key')
    assert.match(key, /^[a-f0-9]{64}$/)
    assert.throws(() => run('--warm-cache'), /source download requested/)
    const entry = resolve(cwd, '.cache/ffmpeg-mac', key)
    const bin = resolve(entry, 'bin')
    mkdirSync(resolve(bin, 'fflib'), { recursive: true })
    const files = ['./fflib/libavcodec.dylib', './ffmpeg', './ffprobe']
    for (const file of files) writeFileSync(resolve(bin, file), file, { mode: 0o755 })
    writeFileSync(resolve(entry, 'SHA256SUMS'), execFileSync('shasum', ['-a', '256', ...files], { cwd: bin }))
    const out = resolve(cwd, 'output')
    assert.match(run('--warm-cache'), /Using verified FFmpeg/)
    run(out)
    assert.equal(readFileSync(resolve(out, 'ffprobe'), 'utf8'), './ffprobe')
    writeFileSync(resolve(bin, files[0]), 'corrupted')
    assert.throws(() => run('--warm-cache'), /source download requested/)
    rmSync(resolve(bin, files[0]))
    assert.throws(() => run('--warm-cache'), /source download requested/)
    assert.notEqual(run('--cache-key', { CFLAGS: '-DTEST_CACHE_CHANGE' }), key)
    writeFileSync(source, pins.replace(/^version=.+$/m, 'version=0.0.0'))
    assert.notEqual(run('--cache-key'), key)
    writeFileSync(source, pins)
    writeFileSync(script, recipe.replace('--enable-shared', '--disable-shared'))
    assert.notEqual(run('--cache-key'), key)
    writeFileSync(script, recipe)
    writeFileSync(resolve(cwd, 'opt/x264/lib/libx264.a'), 'rebuilt')
    assert.notEqual(run('--cache-key'), key)
  })

test('Forge excludes local caches and native build directories without dropping the app build', () => {
  const { ignore } = config.packagerConfig
  for (const path of ['/node_modules/.vite/deps', '/.cache/ffmpeg-linux/bin/ffprobe', '/sidecar-bin/media/ffmpeg']) {
    assert.ok(ignore(path))
  }
  for (const path of ['/.vite/build/main.cjs', '/node_modules/electron-squirrel-startup/index.js']) {
    assert.equal(ignore(path), false)
  }
})

for (const name of ['deb', 'rpm']) {
  test(`CI selects the configured ${name} maker and retains its options`, async () => {
    const job = workflow.split(`  build-${name}:`)[1].split(/\n  [\w-]+:/)[0]
    const target = /--targets=([^\s]+)/.exec(job)?.[1]
    assert.ok(target, 'The Linux job must select a target')
    const maker = config.makers.find(maker => maker.name === name).clone()
    // Test Forge's real target resolution without requiring native RPM/DEB tools.
    maker.isSupportedOnCurrentPlatform = () => true
    maker.ensureExternalBinariesExist = () => {}
    const childTrace = ({ name }, task) => ['load-forge-config', 'resolve-make-targets'].includes(name)
      ? (...args) => task(childTrace, ...args) : async () => {}
    const runner = listrMake(childTrace, {
      dir: resolve('.'), platform: 'linux', arch: 'x64',
      forgeConfig: { ...config, makers: [maker] }, overrideTargets: [target],
    })
    await runner.run()
    assert.equal(runner.ctx.makers.length, 1)
    const selected = runner.ctx.makers[0]()
    await selected.prepareConfig('x64')
    assert.equal(selected.config.options.icon, resolve('build/icons/512x512.png'))
    if (name === 'rpm') {
      assert.equal(selected.config.options.specTemplate, resolve('build/rpm.spec.ejs'))
      assert.ok(selected.config.options.requires.includes('vips-heif'))
    } else {
      assert.ok(selected.config.options.depends.includes('libvips42'))
    }
  })
}
