import { computed, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { formats, originalFormat, type ExportFormat } from './export'
import { issue, makeLayer, snapshot, type Layer, type Template } from './model'

function openLibrary() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('picpress-watermarks', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('library')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function write(db: IDBDatabase, key: string, value: unknown) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('library', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.objectStore('library').put(value, key)
  })
}

type State = { layers: Layer[]; enabled: boolean; index: number }
export function useWatermarks(file: File | null) {
  const editing = ref(false)
  const watermarkOnly = useLocalStorage('watermark.only', false, { writeDefaults: false })
  const formatChoice = useLocalStorage<ExportFormat | 'original'>('watermark.format', 'original', { writeDefaults: false })
  const sourceFormat = originalFormat(file)
  const exportFormat = computed(() => formats.find(f => f === formatChoice.value) ?? sourceFormat ?? 'png')
  const activeSize = ref(0)
  const anchor = ref({ x: .5, y: .5 })
  const state = ref<State>({ layers: [makeLayer()], enabled: false, index: 0 })
  const active = computed(() => state.value.layers[state.value.index]!)
  const selected = ref(false)
  const templates = shallowRef<Template[]>([])
  const storageError = ref('')
  const renderError = ref('')
  const ready = ref(false)
  const problem = computed(() => state.value.enabled ? issue(state.value.layers) || renderError.value : '')
  const past: State[] = [], future: State[] = []
  const canUndo = ref(false), canRedo = ref(false)
  let previous: State, dragging = false, lastEdit = 0
  let lastField = ''
  let db: IDBDatabase | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false

  function capture() { return { ...state.value, layers: snapshot(state.value.layers) } }
  function flags() {
    canUndo.value = !!past.length
    canRedo.value = !!future.length
  }
  function persist() {
    clearTimeout(timer)
    timer = undefined
    if (db && ready.value) void write(db, 'recent', snapshot(state.value.layers)).catch(() => { storageError.value = 'wm.storage' })
  }
  function record() {
    const now = performance.now()
    // Group continuous edits of one field, but never merge a preset, toggle or layer action.
    const current = state.value
    const index = current.index
    const layer = current.layers[index]!
    const prior = previous.layers[index]
    const fields = prior && index === previous.index && current.enabled === previous.enabled &&
      current.layers.length === previous.layers.length
      ? (Object.keys(layer) as (keyof Layer)[]).filter(key => layer[key] !== prior[key]) : []
    const field = fields.length === 1 && ['text', 'font', 'angle', 'size', 'opacity', 'gapX', 'gapY'].includes(fields[0]!)
      ? index + '/' + fields[0] : ''
    if (!field || field !== lastField || !lastEdit || now - lastEdit > 400) {
      past.push(previous)
      if (past.length > 50) past.shift()
    }
    lastField = field
    lastEdit = now
    future.length = 0
    previous = capture()
    flags()
    clearTimeout(timer)
    timer = setTimeout(persist, 300)
  }
  function beginDrag() { dragging = true; lastEdit = 0 }
  function endDrag() {
    if (!dragging) return
    dragging = false
    if (changed()) record()
    lastEdit = 0
  }
  function undo(redo = false) {
    const restored = (redo ? future : past).pop()
    if (!restored) return
    const target = redo ? past : future
    target.push(capture())
    state.value = restored
    selected.value = true
    lastEdit = 0
    previous = capture()
    flags()
    persist()
  }
  function select(index: number) {
    state.value.index = index
    selected.value = true
  }
  function replace(layers: Layer[]) {
    lastEdit = 0
    state.value = { enabled: true, layers: snapshot(layers), index: layers.length - 1 }
    selected.value = true
  }
  function applyPreset(layer: Layer) {
    if (!state.value.enabled) return replace([layer])
    lastEdit = 0
    state.value.layers[state.value.index] = { ...layer }
    selected.value = true
  }
  function add() {
    lastEdit = 0
    state.value.layers.push(makeLayer())
    select(state.value.layers.length - 1)
  }
  function remove() {
    lastEdit = 0
    const { layers, index } = state.value
    if (layers.length === 1) {
      state.value = { enabled: false, layers: [makeLayer()], index: 0 }
      selected.value = false
    } else {
      layers.splice(index, 1)
      select(Math.min(index, layers.length - 1))
    }
  }
  function reorder(delta: number) {
    lastEdit = 0
    const { index, layers } = state.value
    const next = index + delta
    if (!layers[next]) return
    layers.splice(next, 0, layers.splice(index, 1)[0]!)
    select(next)
  }
  async function saveLibrary(next: Template[]) {
    try {
      if (!db) throw new Error()
      await write(db, 'templates', next.map(t => ({ name: t.name, layers: snapshot(t.layers) })))
      templates.value = next
      storageError.value = ''
      return true
    } catch {
      storageError.value = 'wm.storage'
      return false
    }
  }
  async function init() {
    try {
      const connection = await openLibrary()
      if (closed) { connection.close(); return }
      db = connection
      const store = db.transaction('library').objectStore('library')
      const read = <T>(key: string) => new Promise<T>((resolve, reject) => {
        const req = store.get(key)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const [recent, saved] = await Promise.all([read<Layer[]>('recent'), read<Template[]>('templates')])
      if (closed) return
      if (recent?.length) state.value.layers = recent
      if (saved) templates.value = saved
    } catch { storageError.value = 'wm.storage' }
    finally {
      previous = capture()
      ready.value = true
    }
  }
  void init()
  function changed() {
    const current = state.value
    return previous.enabled !== current.enabled || previous.layers.length !== current.layers.length ||
      current.layers.some((layer, i) => (Object.keys(layer) as (keyof Layer)[]).some(k => layer[k] !== previous.layers[i]![k]))
  }
  watch(state, () => {
    if (ready.value && !dragging && changed()) record()
  }, { deep: true })
  function historyKey(e: KeyboardEvent) {
    if (!editing.value || e.isComposing || e.defaultPrevented || !(e.metaKey || e.ctrlKey) ||
      e.key.toLowerCase() !== 'z' || document.querySelector('[role=dialog]') ||
      (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable=true]'))) return
    e.preventDefault()
    undo(e.shiftKey)
  }
  window.addEventListener('keydown', historyKey)
  window.addEventListener('pagehide', persist)
  onUnmounted(() => {
    window.removeEventListener('pagehide', persist)
    window.removeEventListener('keydown', historyKey)
    closed = true
    if (ready.value && (timer || dragging || changed())) persist()
    db?.close()
  })
  return reactive({ editing, watermarkOnly, formatChoice, sourceFormat, exportFormat,
    activeSize, anchor, state, active, selected, ready, templates, storageError, renderError, problem,
    canUndo, canRedo, undo, select, beginDrag, endDrag, add, replace, applyPreset, remove, reorder, saveLibrary })
}
export type Watermarks = ReturnType<typeof useWatermarks>
