import { join } from 'node:path'

function tools(dir) {
  const ext = process.platform === 'win32' ? '.exe' : ''
  return { ffmpeg: join(dir, 'ffmpeg' + ext), ffprobe: join(dir, 'ffprobe' + ext) }
}

export function developmentMediaTools(root) {
  return tools(join(root, 'sidecar-bin', 'media'))
}

export function packagedMediaTools(resources) {
  return tools(join(resources, 'bin'))
}
