import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { closeSync, openSync, readSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { listPackage } from '@electron/asar'
import { packagedMediaTools } from '../shared/media-tools.mjs'

// Pin the actual -version identifiers, including the Windows vendor suffix.
const builds = {
  'darwin-arm64': '9.0.2',
  'win32-x64': '9.0.2-essentials_build-www.gyan.dev',
  'linux-x64': '9.0.2',
}

export function assertMediaTarget(platform, arch) {
  if (!Object.hasOwn(builds, `${platform}-${arch}`)) {
    throw new Error(`Unsupported media target: ${platform}/${arch}`)
  }
}

// Inspect the executable itself. Rosetta can run an Intel tool even in an arm64 build.
export function binaryTarget(header) {
  if (header.length < 64) return 'unsupported'
  if (header.readUInt32LE(0) === 0xfeedfacf && header.readUInt32LE(4) === 0x0100000c) return 'darwin-arm64'
  if (header.toString('latin1', 0, 4) === '\x7fELF' && header[4] === 2 && header[5] === 1 &&
      header.readUInt16LE(18) === 0x3e) return 'linux-x64'
  if (header.toString('latin1', 0, 2) === 'MZ') {
    const pe = header.readUInt32LE(0x3c)
    if (pe + 6 <= header.length && header.readUInt32LE(pe) === 0x4550 &&
        header.readUInt16LE(pe + 4) === 0x8664) return 'win32-x64'
  }
  return 'unsupported'
}

export function verifyToolFiles(entries, expected) {
  const actual = entries.map(entry => entry.replaceAll('\\', '/').replace(/^\//, ''))
    .filter(entry => /(^|\/)ff(mpeg|probe)(\.exe)?$/i.test(entry))
  assert.deepEqual(actual.sort(), [...expected].sort(), 'Missing or extra FFmpeg/FFprobe binaries')
}

export function verifyVersions(target, ffmpeg, ffprobe) {
  const first = /^ffmpeg version (\S+)/.exec(ffmpeg)?.[1]
  const second = /^ffprobe version (\S+)/.exec(ffprobe)?.[1]
  assert.ok(first && first === second, `FFmpeg/FFprobe version mismatch: ${first} vs ${second}`)
  assert.equal(first, builds[target], 'Unexpected FFmpeg release')
  return first
}

export function verifyMediaTools(resources, platform, arch) {
  assertMediaTarget(platform, arch)
  const tools = packagedMediaTools(resources)
  verifyToolFiles(readdirSync(resources, { recursive: true }), Object.values(tools).map(file => 'bin/' + basename(file)))
  verifyToolFiles(listPackage(join(resources, 'app.asar'), {}), [])

  for (const file of Object.values(tools)) {
    const fd = openSync(file, 'r')
    try {
      const header = Buffer.alloc(4096)
      readSync(fd, header)
      assert.equal(binaryTarget(header), `${platform}-${arch}`, `Wrong architecture: ${file}`)
    } finally {
      closeSync(fd)
    }
  }

  const run = (file, option) => execFileSync(file, ['-hide_banner', option], { encoding: 'utf8', timeout: 15000 })
  const release = verifyVersions(`${platform}-${arch}`, run(tools.ffmpeg, '-version'), run(tools.ffprobe, '-version'))
  for (const [option, required] of [
    ['-encoders', ['libx264', 'aac', 'libvpx-vp9', 'libopus']],
    ['-muxers', ['mp4', 'mov', 'webm']],
    ['-filters', ['zscale', 'tonemap']],
  ]) {
    const names = new Set(run(tools.ffmpeg, option).split('\n').map(line => line.trim().split(/\s+/)[1]))
    for (const name of required) assert.ok(names.has(name), `Missing FFmpeg capability: ${name}`)
  }
  console.log(`Verified native FFmpeg and FFprobe ${release} for ${platform}/${arch}`)
}
