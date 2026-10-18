/** A source keeps its import identity even when the view or ZIP layout changes. */
export interface ImageSource {
  id: string
  file: File
  relativePath: string
  rootId?: string
}

export type BatchLayout = 'flat' | 'folders'
export interface ImportResult {
  sources: ImageSource[]
  hasFolders: boolean
  skipped: number
  unreadable: string[]
}
export interface ImportInput {
  entry?: FileSystemEntry
  file?: File
}

const imageExtensions = /\.(jpe?g|png|webp|gif|heic|heif|avif|tiff?)$/i
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'image/tiff'])
export function isSupportedImage(file: File) {
  return imageTypes.has(file.type.toLowerCase()) || imageExtensions.test(file.name)
}

// Capture entries during the drop event, before the DataTransfer store is protected.
export function captureDrop(data: DataTransfer | null): ImportInput[] {
  if (!data) return []
  const inputs = Array.from(data.items).filter(item => item.kind === 'file').map(item => ({
    entry: item.webkitGetAsEntry?.() ?? undefined,
    file: item.getAsFile() ?? undefined,
  }))
  return inputs.length ? inputs : Array.from(data.files, file => ({ file }))
}

export async function scanImages(inputs: ImportInput[], signal: AbortSignal, progress: (count: number) => void): Promise<ImportResult> {
  const result: ImportResult = { sources: [], hasFolders: false, skipped: 0, unreadable: [] }
  const pickerRoots = new Map<string, string>()
  let visited = 0
  async function checkpoint() {
    signal.throwIfAborted()
    if (++visited % 50 === 0) {
      progress(result.sources.length)
      await new Promise(resolve => setTimeout(resolve, 0))
      signal.throwIfAborted()
    }
  }
  async function add(file: File, relativePath: string, rootId?: string) {
    await checkpoint()
    if (isSupportedImage(file)) {
      result.sources.push({ id: crypto.randomUUID(), file, relativePath, rootId })
      progress(result.sources.length)
    } else result.skipped++
  }
  async function walk(entry: FileSystemEntry, path: string, rootId?: string): Promise<void> {
    await checkpoint()
    try {
      if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
        await add(file, path, rootId)
      } else if (entry.isDirectory) {
        const reader = (entry as FileSystemDirectoryEntry).createReader()
        // Chromium returns directory entries in pages, not necessarily all at once.
        while (true) {
          signal.throwIfAborted()
          const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
          if (!entries.length) break
          for (const child of entries) await walk(child, `${path}/${child.name}`, rootId)
        }
      }
    } catch {
      signal.throwIfAborted()
      result.unreadable.push(path)
    }
  }
  for (const input of inputs) {
    signal.throwIfAborted()
    if (input.entry) {
      const folder = input.entry.isDirectory
      result.hasFolders ||= folder
      await walk(input.entry, input.entry.name, folder ? crypto.randomUUID() : undefined)
    } else if (input.file) {
      const path = input.file.webkitRelativePath || input.file.name
      const root = path.includes('/') ? path.split('/')[0]! : undefined
      if (root) {
        result.hasFolders = true
        if (!pickerRoots.has(root)) pickerRoots.set(root, crypto.randomUUID())
      }
      await add(input.file, path, root ? pickerRoots.get(root) : undefined)
    }
  }
  signal.throwIfAborted()
  return result
}

function pathKey(path: string) {
  return path.normalize('NFC').toLowerCase()
}

/** Alias each imported root as a unit; never merge two independent folders. */
export function allocateRoots(incoming: ImageSource[], existing: ImageSource[]): ImageSource[] {
  const used = new Set(existing.filter(s => s.rootId).map(s => pathKey(s.relativePath.split('/')[0]!)))
  const aliases = new Map<string, string>()
  return incoming.map(source => {
    if (!source.rootId) return source
    const [root, ...tail] = source.relativePath.split('/')
    if (!aliases.has(source.rootId)) {
      let alias = root!, suffix = 2
      while (used.has(pathKey(alias))) alias = `${root}_${suffix++}`
      used.add(pathKey(alias))
      aliases.set(source.rootId, alias)
    }
    return { ...source, relativePath: [aliases.get(source.rootId), ...tail].join('/') }
  })
}

export function parentDirectory(path: string) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

// Portable ZIP names: prevent traversal and characters invalid on Windows.
function safeSegment(segment: string) {
  const safe = segment.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '') || '_'
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safe) ? `_${safe}` : safe
}

export interface ExportSource extends ImageSource { outputFormat: string }
export function exportPaths(sources: ExportSource[], layout: BatchLayout): string[] {
  // Reserve directory names before naming files (a folder can be called a_picpress.jpg).
  const directories = new Set<string>()
  const aliases = new Map<string, string>()
  const reserved = new Set<string>()
  if (layout === 'folders') {
    for (const source of sources) {
      const segments = parentDirectory(source.relativePath).split('/').filter(Boolean)
      let original = '', parent = ''
      for (const segment of segments) {
        original = original ? `${original}/${segment}` : segment
        if (!aliases.has(original)) {
          const base = safeSegment(segment)
          let name = base, suffix = 2
          let candidate = parent ? `${parent}/${name}` : name
          while (reserved.has(pathKey(candidate))) {
            name = `${base}_${suffix++}`
            candidate = parent ? `${parent}/${name}` : name
          }
          aliases.set(original, candidate)
          reserved.add(pathKey(candidate))
          directories.add(pathKey(candidate))
        }
        parent = aliases.get(original)!
      }
    }
  }
  const used = new Set(directories)
  return sources.map(source => {
    const directory = layout === 'folders' ? aliases.get(parentDirectory(source.relativePath)) : undefined
    const stem = safeSegment(source.file.name.replace(/\.[^.]+$/, '')) + '_picpress'
    const prefix = directory ? `${directory}/` : ''
    let name = `${prefix}${stem}.${source.outputFormat}`, suffix = 2
    while (used.has(pathKey(name))) name = `${prefix}${stem}_${suffix++}.${source.outputFormat}`
    used.add(pathKey(name))
    return name
  })
}

export function readPreference(key: string, fallback: string): string {
  try { return localStorage.getItem(`batch.${key}`) ?? fallback } catch { return fallback }
}
export function writePreference(key: string, value: string) {
  try { localStorage.setItem(`batch.${key}`, value) } catch { /* Storage can be disabled. */ }
}
export function readLayout(key: string, fallback: BatchLayout): BatchLayout {
  const value = readPreference(key, fallback)
  return value === 'flat' || value === 'folders' ? value : fallback
}
