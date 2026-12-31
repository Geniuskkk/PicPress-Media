import { execFileSync } from 'child_process'
import { existsSync, readdirSync, statSync } from 'fs'
import { basename, dirname, join, relative, resolve } from 'path'

function listMachODependencies(file) {
  const output = execFileSync('otool', ['-L', file], { encoding: 'utf8' })
  return output
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(' (compatibility version')[0].trim())
}

function listMachORpaths(file) {
  const output = execFileSync('otool', ['-l', file], { encoding: 'utf8' })
  const rpaths = []
  const lines = output.split('\n')

  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('cmd LC_RPATH')) continue

    const pathLine = lines.slice(i + 1, i + 4).find((line) => line.trim().startsWith('path '))
    const match = pathLine?.trim().match(/^path (.+) \(offset \d+\)$/)
    if (match) rpaths.push(match[1])
  }

  return rpaths
}

function listDylibs(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return listDylibs(path)
    if (entry.isFile() && entry.name.endsWith('.dylib')) return [path]
    return []
  })
}

function removeDuplicateRpaths(files) {
  for (const file of files) {
    const counts = new Map()

    for (const rpath of listMachORpaths(file)) {
      const previousCount = counts.get(rpath) ?? 0
      counts.set(rpath, previousCount + 1)

      if (previousCount > 0) {
        execFileSync('install_name_tool', ['-delete_rpath', rpath, file], { stdio: 'inherit' })
      }
    }
  }
}

function signMacCode(file) {
  const identity = process.env.APPLE_SIGNING_IDENTITY
  const args = ['--force', '--sign', identity || '-', '--options', 'runtime',
    identity ? '--timestamp' : '--timestamp=none']
  if (file.endsWith('.app')) args.push('--entitlements', resolve('build/entitlements.mac.plist'))
  execFileSync('codesign', [...args, file], { stdio: 'inherit' })
}

// @electron/osx-sign always runs a verification pass. Sign nested code
// inside-out after Packager finishes updating the Electron framework.
export function signMacApplication(app) {
  function signNestedCode(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        signNestedCode(path)
        if (/\.(app|framework|xpc)$/.test(entry.name)) signMacCode(path)
      } else if (entry.isFile() && (/\.(dylib|node)$/.test(entry.name) || (statSync(path).mode & 0o111))) {
        signMacCode(path)
      }
    }
  }
  signNestedCode(join(app, 'Contents', 'Frameworks'))
  signMacCode(app)
}

function assertBundledDependenciesExist(files, executableDir) {
  const missing = []

  for (const file of files) {
    for (const dep of listMachODependencies(file)) {
      let resolvedPath = null

      if (dep.startsWith('@loader_path/')) {
        resolvedPath = join(dirname(file), dep.replace('@loader_path/', ''))
      } else if (dep.startsWith('@executable_path/')) {
        resolvedPath = join(executableDir, dep.replace('@executable_path/', ''))
      }

      if (!resolvedPath) continue
      if (!existsSync(resolvedPath)) {
        missing.push(`${file}\n  ${dep} -> ${resolvedPath}`)
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Bundled macOS sidecar has missing bundled dependencies:\n${missing.join('\n\n')}`
    )
  }
}

function assertNoExternalMacLibraries(files) {
  const offenders = []

  for (const file of files) {
    const externalDeps = listMachODependencies(file).filter((dep) => {
      if (dep.startsWith('/System/Library/')) return false
      if (dep.startsWith('/usr/lib/')) return false
      if (dep.startsWith('@executable_path/')) return false
      if (dep.startsWith('@loader_path/')) return false
      return true
    })

    if (externalDeps.length > 0) {
      offenders.push(`${file}\n${externalDeps.map((dep) => `  ${dep}`).join('\n')}`)
    }
  }

  if (offenders.length > 0) {
    throw new Error(
      `Bundled macOS sidecar still links to external dynamic libraries:\n${offenders.join('\n\n')}`
    )
  }
}

function bundleMacSidecarLibraries(resourcesDir, sidecarPath) {
  const binDir = join(resourcesDir, 'bin')
  const imageLibs = join(binDir, 'lib')
  const modules = existsSync(imageLibs) ? listDylibs(imageLibs) : []

  try {
    execFileSync(
      'dylibbundler',
      [
        '-of',
        '-cd',
        '-b',
        '-ns',
        '-x',
        basename(sidecarPath),
        ...modules.flatMap((file) => ['-x', relative(binDir, file)]),
        '-d',
        'lib',
        '-p',
        '@executable_path/lib/',
      ],
      {
        cwd: binDir,
        stdio: 'inherit',
      }
    )
  } catch (error) {
    throw new Error(
      `Failed to bundle Go sidecar dylibs with dylibbundler. Install it first with \"brew install dylibbundler\".\n\n${String(
        error instanceof Error ? error.message : error
      )}`
    )
  }

  const copiedLibraries = listDylibs(binDir)

  const executables = [sidecarPath, join(binDir, 'ffmpeg'), join(binDir, 'ffprobe')]
  const bundledFiles = [...executables, ...copiedLibraries]
  removeDuplicateRpaths(bundledFiles)
  assertNoExternalMacLibraries(bundledFiles)
  assertBundledDependenciesExist(bundledFiles, binDir)
  // Strip local symbols only in the staged copy, before signing. Keep exported plugin entry points.
  execFileSync('strip', ['-x', '-S', ...copiedLibraries], { stdio: 'inherit' })
  for (const file of [...copiedLibraries, ...executables]) signMacCode(file)
}

export default async function verifySidecar(resourcesDir, platform) {
  const candidates = [
    join(resourcesDir, 'bin', 'picpress'),
    join(resourcesDir, 'bin', 'picpress.exe'),
  ]

  if (!candidates.some((file) => existsSync(file))) {
    throw new Error(
      `Bundled Go sidecar not found in packaged resources. Checked:\n${candidates
        .map((file) => `  ${file}`)
        .join('\n')}`
    )
  }

  if (platform === 'darwin') {
    bundleMacSidecarLibraries(resourcesDir, join(resourcesDir, 'bin', 'picpress'))
  }
}
