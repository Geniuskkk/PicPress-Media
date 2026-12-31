import { net } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, readFile, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

const repo = 'Geniuskkk/PicPress-Media'
export const releasesURL = `https://github.com/${repo}/releases`
const versionPattern = /^v(\d+\.\d+\.\d+)$/
export interface Asset { name: string; size: number; digest: string }
export interface Release { version: string; body: string; asset?: Asset }

export function newer(version: string, current: string) {
  const parts = current.split('.').map(Number)
  for (const [i, value] of version.split('.').map(Number).entries()) {
    if (value !== parts[i]) return value > parts[i]
  }
  return false
}

export function installerExtension(platform: string, arch: string, osRelease = '') {
  if (platform === 'darwin' && arch === 'arm64') return 'dmg'
  if (arch !== 'x64') return
  if (platform === 'win32') return 'exe'
  if (platform !== 'linux') return
  const ids = osRelease.match(/^ID(?:_LIKE)?=.*$/gm)?.join(' ').toLowerCase() ?? ''
  if (/\b(debian|ubuntu|linuxmint)\b/.test(ids)) return 'deb'
  if (/\b(fedora|rhel|centos|suse|opensuse|rocky|almalinux)\b/.test(ids)) return 'rpm'
}

interface GitHubRelease {
  tag_name: string
  prerelease: boolean
  draft: boolean
  body: string | null
  assets: Asset[]
}

export function parseRelease(data: GitHubRelease, extension?: string): Release {
  const version = versionPattern.exec(data.tag_name)?.[1]
  if (!version || data.draft || data.prerelease || !Array.isArray(data.assets)) throw new Error('Invalid release')
  const asset = data.assets.find(a => {
    if (!extension || !/^[a-z0-9._-]+$/i.test(a.name) || !a.name.includes(version)) return false
    if (!Number.isSafeInteger(a.size) || a.size <= 0 || !/^sha256:[a-f0-9]{64}$/i.test(a.digest)) return false
    const name = a.name.toLowerCase()
    switch (extension) {
      case 'dmg': return /-arm64\.dmg$/.test(name)
      case 'exe': return /setup\.exe$/.test(name) && !/arm64|ia32|x86(?!_64)/.test(name)
      case 'deb': return /_amd64\.deb$/.test(name)
      case 'rpm': return /\.x86_64\.rpm$/.test(name)
      default: return false
    }
  })
  return {
    version, body: typeof data.body === 'string' ? data.body.slice(0, 65536) : '',
    asset: asset && { name: asset.name, size: asset.size, digest: asset.digest.toLowerCase() },
  }
}

export async function latestRelease(signal: AbortSignal) {
  const response = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PicPress-Media' },
  })
  if (!response.ok) throw new Error('Release unavailable')
  const os = process.platform === 'linux' ? await readFile('/etc/os-release', 'utf8').catch(() => '') : ''
  return parseRelease(await response.json() as GitHubRelease, installerExtension(process.platform, process.arch, os))
}

export async function releaseNotes(release: Release, language: string) {
  const file = language === 'zh-CN' ? 'zh-CN' : 'en'
  try {
    const url = `https://raw.githubusercontent.com/${repo}/v${release.version}/release-notes/${release.version}/${file}.md`
    const res = await net.fetch(url, { signal: AbortSignal.timeout(6000) })
    if (res.ok) return (await res.text()).slice(0, 65536).trim() || release.body
  } catch { /* The release body is available offline. */ }
  return release.body
}

export class IntegrityError extends Error {}

async function identity(path: string) {
  try {
    const file = await lstat(path)
    if (!file.isFile()) throw new Error('Invalid destination')
    return [file.dev, file.ino, file.size, file.mtimeMs].join(':')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}

export async function verifyInstaller(path: string, asset: Asset) {
  const before = await identity(path)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  if (!before || before !== await identity(path) || 'sha256:' + hash.digest('hex') !== asset.digest) throw new IntegrityError()
}

export async function downloadInstaller(version: string, asset: Asset, destination: string,
  signal: AbortSignal, progress: (bytes: number, speed: number) => void) {
  const original = await identity(destination)
  const temp = join(dirname(destination), `.picpress-${randomUUID()}.part`)
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), 45000)
  const stop = AbortSignal.any([signal, timeout.signal])
  try {
    const response = await net.fetch(`${releasesURL}/download/v${version}/${asset.name}`, { signal: stop })
    if (!response.ok || !response.body) throw new Error('Download unavailable')
    const hash = createHash('sha256')
    let bytes = 0, lastBytes = 0, last = performance.now()
    await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), async function* (source) {
      for await (const chunk of source) {
        timer.refresh()
        bytes += chunk.byteLength
        if (bytes > asset.size) throw new IntegrityError()
        hash.update(chunk)
        const now = performance.now()
        if (now - last >= 250 || bytes === asset.size) {
          progress(bytes, (bytes - lastBytes) * 1000 / Math.max(1, now - last))
          lastBytes = bytes
          last = now
        }
        yield chunk
      }
    }, createWriteStream(temp, { flags: 'wx', mode: 0o600 }), { signal: stop })
    if (bytes !== asset.size || 'sha256:' + hash.digest('hex') !== asset.digest) throw new IntegrityError()
    if (original !== await identity(destination)) throw new Error('Destination changed')
    stop.throwIfAborted()
    await rename(temp, destination)
  } finally {
    clearTimeout(timer)
    await unlink(temp).catch(() => {})
  }
}
