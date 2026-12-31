<template>
  <AppDialog :open="open" :title="t('wm.templates')" @close="close">
    <template v-if="!mode">
      <h3 class="mb-2 text-sm font-semibold">{{ t('wm.presets') }}</h3>
      <div class="grid grid-cols-4 gap-2">
        <PresetTile v-for="item in builtins" :key="item.label" :layers="item.layers" :label="item.label" @click="wm.applyPreset(item.layers[0]!); close()" />
      </div>
      <h3 class="mb-2 mt-5 text-sm font-semibold">{{ t('wm.mine') }}</h3>
      <p v-if="!wm.templates.length" class="text-sm text-muted-foreground">{{ t('wm.empty') }}</p>
      <div v-for="(item, i) in wm.templates" :key="item.name" class="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
        <PresetTile class="w-24 shrink-0" :layers="item.layers" :label="item.name" @click="apply(item)" />
        <Button variant="ghost" class="ml-auto" size="sm" @click="edit('rename', i)">{{ t('wm.rename') }}</Button>
        <Button variant="ghost" size="sm" :disabled="!wm.state.enabled || !!wm.problem" @click="edit('overwrite', i)">{{ t('wm.overwrite') }}</Button>
        <Button variant="ghost" size="icon-sm" :aria-label="t('wm.remove')" @click="edit('remove', i)"><Trash2 /></Button>
      </div>
    </template>
    <form v-else id="wm-library" class="swap text-sm" @submit.prevent="confirm">
      <label v-if="mode === 'save' || mode === 'rename'" class="grid gap-2">
        {{ t('wm.name') }}<Input v-model="name" maxlength="80" autofocus required />
      </label>
      <p v-else>{{ t(mode === 'remove' ? 'wm.deleteHint' : 'wm.overwriteHint', { name }) }}</p>
      <p v-if="duplicate" class="reveal mt-2 text-destructive">{{ t('wm.nameTaken') }}</p>
    </form>
    <p v-if="wm.storageError" role="alert" class="text-sm text-destructive">{{ t(wm.storageError) }}</p>
    <template #footer>
      <Button variant="outline" :disabled="busy" @click="close">{{ t(mode ? 'common.cancel' : 'common.close') }}</Button>
      <Button v-if="mode" type="submit" form="wm-library" :variant="mode === 'remove' ? 'destructive' : 'default'"
        :disabled="busy || duplicate || !name.trim()">{{ t('wm.' + mode) }}</Button>
    </template>
  </AppDialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Trash2 } from '@lucide/vue'
import AppDialog from '@/components/AppDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PresetTile from './PresetTile.vue'
import { snapshot, type Layer } from './model'
import type { Watermarks } from './useWatermarks'
const props = defineProps<{ wm: Watermarks; builtins: { label: string; layers: Layer[] }[] }>()
const { t } = useI18n()
const { wm } = props
type Mode = 'rename' | 'overwrite' | 'remove' | 'save' | ''
const mode = ref<Mode>(''), name = ref(''), index = ref(-1)
const open = ref(false), busy = ref(false)
const duplicate = computed(() => wm.templates.some((item, i) => i !== index.value && item.name === name.value.trim()))
function edit(action: Mode = '', i = -1) {
  mode.value = action
  index.value = i
  name.value = wm.templates[i]?.name ?? ''
  open.value = true
}
function close() { if (!busy.value) open.value = false }
function apply(item: { layers: Layer[] }) {
  wm.replace(item.layers)
  close()
}
async function confirm() {
  if (busy.value || duplicate.value || !name.value.trim()) return
  const next = [...wm.templates]
  const i = index.value
  if (mode.value === 'remove') next.splice(i, 1)
  else next[i < 0 ? next.length : i] = {
    name: name.value.trim(), layers: mode.value === 'rename' ? next[i]!.layers : snapshot(wm.state.layers),
  }
  busy.value = true
  const saved = await wm.saveLibrary(next)
  busy.value = false
  if (saved) edit()
}
defineExpose({ edit })
</script>
