<template>
  <Dialog :open="open" @update:open="setOpen">
    <DialogTrigger as-child>
      <Button variant="ghost" size="icon-sm" class="relative ml-1 text-gray-600 dark:text-gray-300"
        data-testid="settings" :aria-label="t('settings.title')" :title="hint">
        <FontAwesomeIcon :icon="faGear" class="text-lg" aria-hidden="true" />
        <span v-if="downloading" class="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-white">
          <FontAwesomeIcon :icon="faArrowDown" aria-hidden="true" />
        </span>
        <span v-else-if="badge" data-testid="update-badge" class="absolute top-0.5 right-0.5 size-2.5 rounded-full border-2 border-background bg-red-500" />
        <span v-if="hint !== t('settings.title')" class="sr-only">{{ hint }}</span>
      </Button>
    </DialogTrigger>
    <DialogContent :aria-describedby="undefined" class="max-h-[88vh] overflow-y-auto sm:max-w-[30rem] gap-0 p-6 rounded-2xl">
      <DialogTitle class="mb-5 text-xl">{{ t('settings.title') }}</DialogTitle>
      <section class="space-y-3 pb-5">
        <h2 class="text-sm font-semibold">{{ t('settings.general') }}</h2>
        <label class="flex items-center justify-between gap-3 text-sm">
          {{ t('settings.language') }}
          <select :value="language" data-testid="settings-language" class="w-36 text-sm" @change="setLocale(($event.target as HTMLSelectElement).value as Language)">
            <option value="system">{{ t('settings.system') }}</option>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
          </select>
        </label>
        <label class="flex items-center justify-between gap-3 text-sm">
          {{ t('settings.importPrompt') }}
          <input type="checkbox" role="switch" class="preference" :checked="askImport" @change="toggleImport" />
        </label>
      </section>
      <section class="border-y py-5">
        <h2 id="appearance-title" class="mb-3 text-sm font-semibold">{{ t('settings.appearance') }}</h2>
        <div class="grid grid-cols-3 gap-2" role="group" aria-labelledby="appearance-title">
          <button v-for="option in themes" :key="option.value" :data-testid="'theme-' + option.value"
            :aria-pressed="theme === option.value" @click="theme = option.value"
            class="flex items-center justify-center gap-2 rounded-xl border py-3 text-sm transition-colors hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-blue-700 dark:aria-pressed:text-blue-400">
            <FontAwesomeIcon :icon="option.icon" aria-hidden="true" />
            {{ t('settings.' + option.value) }}
          </button>
        </div>
      </section>
      <section ref="updatePanel" class="pt-5 space-y-3 text-sm">
        <h2 class="font-semibold">{{ t('settings.updates') }}</h2>
        <template v-if="state">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>{{ t('settings.current') }} <span class="text-muted-foreground">v{{ state.current }}</span></span>
            <Button size="sm" variant="outline" :disabled="busy" @click="command('check')">
              <FontAwesomeIcon :icon="faArrowsRotate" :spin="state.phase === 'checking'" aria-hidden="true" />
              {{ t(state.phase === 'checking' ? 'settings.checking' : state.error === 'checkFailed' ? 'settings.retry' : 'settings.check') }}
            </Button>
          </div>
          <label class="flex items-center justify-between gap-3">
            {{ t('settings.automatic') }}
            <input type="checkbox" role="switch" class="preference" :checked="state.automatic" @change="command(state.automatic ? 'disable' : 'enable')" />
          </label>
          <div v-if="state.error" role="alert" class="text-destructive">
            {{ t('settings.' + state.error) }}
            <Button v-if="!state.release || state.phase === 'idle'" variant="link" size="sm" @click="command('releases')">GitHub</Button>
          </div>
          <p v-else-if="state.phase === 'current'" role="status" class="text-muted-foreground">{{ t('settings.latest') }}</p>
          <div v-if="state.release && state.phase !== 'checking' && state.phase !== 'idle'" class="rounded-xl bg-muted/50 p-3.5 space-y-3">
            <div class="flex flex-wrap justify-between gap-1 items-center">
              <strong class="font-medium">{{ t('settings.available', state.release) }}</strong>
              <span v-if="state.release.skipped" class="text-xs text-muted-foreground">{{ t('settings.skipped') }}</span>
            </div>
            <template v-if="downloading && state.progress && state.release.size">
              <div class="flex items-center justify-between gap-2 text-xs tabular-nums">
                <span>{{ t('settings.downloading') }} · {{ percent }}%</span>
                <span>{{ formatSize(Math.round(state.progress.speed)) }}/s</span>
              </div>
              <progress class="w-full accent-primary" :value="state.progress.bytes" :max="state.release.size" :aria-label="t('settings.downloading')" />
              <Button size="sm" variant="outline" @click="command('cancel')">{{ t('common.cancel') }}</Button>
            </template>
            <template v-else-if="state.phase === 'ready' || state.phase === 'opening'">
              <p role="status" class="text-muted-foreground">{{ t('settings.ready') }}</p>
              <div class="flex flex-wrap gap-2">
                <Button size="sm" :disabled="busy" @click="command('open')">{{ t(state.phase === 'opening' ? 'settings.verifying' : 'settings.open') }}</Button>
                <Button size="sm" variant="outline" :disabled="busy" @click="command('reveal')">{{ t('settings.reveal') }}</Button>
              </div>
            </template>
            <template v-else>
              <p v-if="!state.release.size" class="text-muted-foreground">{{ t('settings.noAsset') }}</p>
              <div class="flex flex-wrap gap-2">
                <Button v-if="state.release.size" size="sm" :disabled="busy" @click="command('download')">
                  {{ t('settings.download') }} · {{ formatSize(state.release.size) }}
                </Button>
                <Button v-if="!state.release.skipped" size="sm" variant="ghost" :disabled="busy" @click="command('skip')">{{ t('settings.skip') }}</Button>
              </div>
            </template>
            <details v-if="notes" open>
              <summary class="cursor-pointer font-medium">{{ t('settings.notes') }}</summary>
              <p class="mt-2 max-h-36 overflow-auto whitespace-pre-wrap wrap-anywhere text-xs leading-relaxed text-muted-foreground">{{ notes }}</p>
            </details>
            <button class="text-primary hover:underline" @click="command('releases')">{{ t('settings.releasePage') }} ↗</button>
          </div>
        </template>
        <p v-else class="text-muted-foreground">{{ t('settings.desktop') }}</p>
      </section>
    </DialogContent>
  </Dialog>
  <div v-if="toast && !open" role="status" class="fixed top-16 right-4 z-50 rounded-xl bg-card shadow-lg border px-4 py-3 text-sm">
    {{ t('settings.ready') }}
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { faGear, faCircleHalfStroke, faSun, faMoon, faArrowDown, faArrowsRotate } from '@fortawesome/free-solid-svg-icons'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { language, setLocale, type Language } from '@/i18n'
import { theme } from './appearance'
import { readPreference, writePreference } from '@/features/image/batchPreferences'
import { formatSize } from '@/utils/format'
import type { UpdateAction, UpdateState } from '@shared/updates'

const themes = [
  { value: 'auto', icon: faCircleHalfStroke }, { value: 'light', icon: faSun }, { value: 'dark', icon: faMoon },
] as const
const { t, locale } = useI18n()
const open = ref(false)
const askImport = ref(true)
const bridge = window.electronAPI?.updates
const state = ref<UpdateState>()
const updatePanel = ref<HTMLElement>()
const notes = ref('')
const toast = ref(false)
let toastTimer: ReturnType<typeof setTimeout> | undefined
const busy = computed(() => ['checking', 'choosing', 'downloading', 'opening'].includes(state.value?.phase ?? ''))
const downloading = computed(() => state.value?.phase === 'downloading')
const badge = computed(() => state.value?.release && !state.value.release.skipped)
const percent = computed(() => Math.floor((state.value?.progress?.bytes ?? 0) * 100 / (state.value?.release?.size || 1)))
const hint = computed(() => {
  if (downloading.value) return t('settings.downloading') + ' ' + percent.value + '%'
  if (state.value?.phase === 'ready') return t('settings.ready')
  if (badge.value) return t('settings.available', { version: state.value?.release?.version })
  return t('settings.title')
})

function toggleImport() {
  askImport.value = !askImport.value
  writePreference('rememberImport', String(!askImport.value))
}
function setOpen(value: boolean, check = false) {
  open.value = value
  if (!value) return
  askImport.value = readPreference('rememberImport', 'false') !== 'true'
  toast.value = false
  if (check || (state.value?.phase === 'idle' && state.value.release)) void command('check')
  if (check || state.value?.release) void nextTick(showUpdate)
}
function showUpdate() {
  updatePanel.value?.scrollIntoView({ block: 'nearest' })
}
watch(() => state.value?.phase, (_, previous) => {
  if (open.value && previous === 'checking') showUpdate()
}, { flush: 'post' })

async function command(action: UpdateAction) {
  if (bridge) state.value = await bridge.run(action)
}

watch([open, locale, () => state.value?.release?.version, () => state.value?.phase === 'idle'], async ([visible, lang, version, idle], _, onCleanup) => {
  notes.value = ''
  if (!visible || !version || !bridge || idle) return
  let stale = false
  onCleanup(() => { stale = true })
  const result = await bridge.notes(lang).catch(() => '')
  if (!stale) notes.value = result.replace(/^# PicPress Media v[\d.]+\s*/i, '').replace(/^#+\s+/gm, '').replace(/\*\*|`/g, '').trim()
})

const offChange = bridge?.onChange(next => {
  if (next.phase === 'ready' && downloading.value && !open.value) {
    toast.value = true
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.value = false }, 4000)
  }
  state.value = next
})
const offSettings = bridge?.onSettings(check => setOpen(true, check))
void command('state')

function shortcut(event: KeyboardEvent) {
  const mac = navigator.platform.startsWith('Mac')
  if (event.key !== ',' || !(mac ? event.metaKey : event.ctrlKey) || event.shiftKey || event.altKey) return
  event.preventDefault()
  setOpen(true)
}
window.addEventListener('keydown', shortcut)
onUnmounted(() => {
  offChange?.()
  offSettings?.()
  clearTimeout(toastTimer)
  window.removeEventListener('keydown', shortcut)
})
</script>
<style scoped>
input.preference {
  appearance: none;
  position: relative;
  width: 36px;
  height: 21px;
  background: var(--input);
  border-radius: 12px;
  cursor: pointer;
  transition: background .15s;
}
input.preference:checked { background: var(--primary); }
input.preference::after {
  content: '';
  position: absolute;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  top: 2px;
  left: 2px;
  background: white;
  box-shadow: 0 1px 3px #0003;
  transition: transform .15s;
}
input.preference:checked::after { transform: translateX(15px); }
</style>
