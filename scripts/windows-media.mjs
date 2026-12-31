import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// Checked against the publisher's .zip.sha256 and the downloaded archive.
// Never fetch the expected digest from the same server during packaging.
const release = 'ffmpeg-9.0.2-essentials_build'
const url = 'https://www.gyan.dev/ffmpeg/builds/packages/' + release + '.zip'
const expected = '60f467265b1e312373dbcd92200c2618a74850f98d3d078e94296bb3fa2047ba'

async function verified(path) {
  const digest = createHash('sha256')
  try {
    for await (const chunk of createReadStream(path)) digest.update(chunk)
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
  return digest.digest('hex') === expected
}

export async function prepareWindowsMedia(output) {
  const system = join(process.env.SystemRoot, 'System32')
  const cache = resolve('.cache/ffmpeg-win')
  await mkdir(cache, { recursive: true })
  const archive = join(cache, release + '.zip')
  const temp = await mkdtemp(join(cache, 'extract-'))
  try {
    if (!await verified(archive)) {
      const download = join(temp, 'download.zip')
      execFileSync(join(system, 'curl.exe'), ['-fsSL', '--proto', '=https', '--retry', '3', '--max-time', '300', url, '-o', download], { stdio: 'inherit' })
      if (!await verified(download)) throw new Error('Gyan FFmpeg ZIP SHA-256 mismatch')
      await rename(download, archive)
    }
    // Windows includes bsdtar. Only extract the two executables and the license.
    const files = ['bin/ffmpeg.exe', 'bin/ffprobe.exe', 'LICENSE']
    execFileSync(join(system, 'tar.exe'), ['-xf', archive, '-C', temp, ...files.map(file => release + '/' + file)])
    const licenses = join(output, 'licenses')
    await mkdir(licenses, { recursive: true })
    for (const tool of ['ffmpeg.exe', 'ffprobe.exe']) {
      await copyFile(join(temp, release, 'bin', tool), join(output, tool))
    }
    await copyFile(join(temp, release, 'LICENSE'), join(licenses, 'ffmpeg-LICENSE'))
    await writeFile(join(licenses, 'ffmpeg-BUILDINFO.txt'), url + '\nSHA-256 ' + expected + '\n')
  } finally {
    await rm(temp, { force: true, recursive: true })
  }
}
