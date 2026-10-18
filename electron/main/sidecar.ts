import { app } from 'electron'
import { randomBytes } from 'node:crypto'
import { spawn, ChildProcess } from 'child_process'
import { join } from 'path'
import { createServer } from 'net'
import { existsSync, chmodSync } from 'fs'
import ffmpegPath from 'ffmpeg-static'
import ffprobe from 'ffprobe-static'

export const apiToken = randomBytes(32).toString('hex')
export const controlToken = randomBytes(32).toString('hex')

let sidecarProcess: ChildProcess | null = null
let sidecarStartupError: Error | null = null
let sidecarStderr = ''
let sidecarExitPromise: Promise<void> | null = null
let sidecarExitResolve: (() => void) | null = null

function rememberSidecarStderr(data: Buffer): void {
  sidecarStderr = `${sidecarStderr}${data.toString()}`.slice(-4000)
}

function buildSidecarError(message: string): Error {
  const stderr = sidecarStderr.trim()
  if (!stderr) return new Error(message)
  return new Error(`${message}\n\nLast sidecar stderr:\n${stderr}`)
}

/** Find a free TCP port on 127.0.0.1 */
function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to get port'))
        return
      }
      const port = addr.port
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

/** Absolute path to the Go sidecar binary */
function getBinaryPath(): string {
  const ext = process.platform === 'win32' ? '.exe' : ''
  const name = `picpress${ext}`

  if (app.isPackaged) {
    return join(process.resourcesPath, 'bin', name)
  }
  // Dev: binary lives in <project-root>/sidecar-bin/
  return join(app.getAppPath(), 'sidecar-bin', name)
}

/** Absolute path to the bundled ffmpeg binary */
function getFfmpegPath(): string {
  if (app.isPackaged) {
    const ext = process.platform === 'win32' ? '.exe' : ''
    return join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      'ffmpeg-static',
      `ffmpeg${ext}`
    )
  }
  // Dev: use ffmpeg-static from node_modules
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const p = ffmpegPath
  if (!p) throw new Error('ffmpeg-static returned null')
  return p
}

/** Absolute path to the bundled ffprobe binary */
function getFfprobePath(): string {
  if (app.isPackaged) {
    const ext = process.platform === 'win32' ? '.exe' : ''
    const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'ia32' : 'x64'
    return join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      'ffprobe-static',
      'bin',
      process.platform,
      arch,
      `ffprobe${ext}`
    )
  }
  // Dev: use ffprobe-static from node_modules
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const p = ffprobe.path
  if (!p) throw new Error('ffprobe-static returned null')
  return p
}

/**
 * Start the Go sidecar process.
 * Returns the port it is listening on.
 */
export async function startSidecar(): Promise<number> {
  const port = await getAvailablePort()
  const binaryPath = getBinaryPath()
  sidecarStartupError = null
  sidecarStderr = ''

  if (!existsSync(binaryPath)) {
    throw new Error(
      `Go binary not found at:\n  ${binaryPath}\n\nRun "npm run build:go" to compile it first.`
    )
  }

  // Ensure the binary is executable on Unix-like systems
  if (process.platform !== 'win32') {
    try {
      chmodSync(binaryPath, 0o755)
    } catch {
      // Non-fatal: may already be executable
    }
  }

  const ffmpegPath = getFfmpegPath()
  const ffprobePath = getFfprobePath()

  // On Windows (packaged), the bundled MinGW64 DLLs live alongside picpress.exe
  // in resources/bin/. Add that directory to PATH so Windows DLL loader finds them.
  const spawnEnv: Record<string, string | undefined> = {
    ...process.env,
    PORT: String(port),
    PIC_PRESS_API_TOKEN: apiToken,
    PIC_PRESS_CONTROL_TOKEN: controlToken,
    PIC_PRESS_VIDEO_DIR: join(app.getPath('userData'), 'video-work'),
    PIC_PRESS_UI_ORIGINS: MAIN_WINDOW_VITE_DEV_SERVER_URL ? new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin : 'null',
    FFMPEG_PATH: ffmpegPath,
    FFPROBE_PATH: ffprobePath,
  }
  if (app.isPackaged && process.platform !== 'linux') {
    spawnEnv.VIPSHOME = join(process.resourcesPath, 'bin')
    spawnEnv.LIBHEIF_PLUGIN_PATH = join(process.resourcesPath, 'bin', 'lib', 'libheif')
  }
  if (process.platform === 'win32' && app.isPackaged) {
    const binDir = join(process.resourcesPath, 'bin')
    spawnEnv.PATH = `${binDir};${process.env.PATH ?? ''}`
  }

  sidecarExitPromise = new Promise((resolve) => {
    sidecarExitResolve = resolve
  })

  sidecarProcess = spawn(binaryPath, [], {
    env: spawnEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  sidecarProcess.stdout?.on('data', (data: Buffer) => {
    process.stdout.write(`[sidecar] ${data}`)
  })
  sidecarProcess.stderr?.on('data', (data: Buffer) => {
    rememberSidecarStderr(data)
    process.stderr.write(`[sidecar] ${data}`)
  })
  sidecarProcess.on('error', (error) => {
    sidecarStartupError = buildSidecarError(`Failed to start Go sidecar: ${error.message}`)
    sidecarExitResolve?.()
  })
  sidecarProcess.on('exit', (code, signal) => {
    console.log(`[sidecar] exited — code=${code} signal=${signal}`)
    if (code !== 0 || signal !== null) {
      sidecarStartupError = buildSidecarError(
        `Go sidecar exited before becoming ready (code=${code} signal=${signal})`
      )
    }
    sidecarProcess = null
    sidecarExitResolve?.()
    sidecarExitResolve = null
  })

  return port
}

/**
 * Poll /api/health until the Go server is ready or timeout is reached.
 */
export async function waitForReady(port: number, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (sidecarStartupError) {
      throw sidecarStartupError
    }

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`)
      if (res.ok) return
    } catch {
      // Server not up yet
    }
    await new Promise((r) => setTimeout(r, 300))
  }

  if (sidecarStartupError) {
    throw sidecarStartupError
  }

  throw buildSidecarError(`Go sidecar did not become ready within ${timeoutMs / 1000}s`)
}

/**
 * Gracefully terminate the Go sidecar process and wait for it to exit.
 * Falls back to SIGKILL if SIGTERM does not work within 5 seconds.
 */
export async function killSidecar(): Promise<void> {
  if (!sidecarProcess || sidecarProcess.killed) {
    return
  }

  const proc = sidecarProcess
  sidecarProcess = null

  proc.kill('SIGTERM')

  // Wait for exit, or force-kill after 5 seconds
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, 5_000) })
  const exited = sidecarExitPromise ?? Promise.resolve()

  await Promise.race([exited, timeout])
  clearTimeout(timer)

  if (proc.exitCode === null && proc.signalCode === null) {
    proc.kill('SIGKILL')
    await exited
  }

  sidecarExitResolve = null
  sidecarStartupError = null
}
