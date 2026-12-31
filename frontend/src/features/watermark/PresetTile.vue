<template>
  <button type="button" :title="label" class="pressable min-w-0 rounded-lg text-xs" :aria-label="label">
    <canvas ref="canvas" width="264" height="164" class="w-full rounded-lg border bg-linear-to-br from-white via-slate-100 to-slate-500 transition-colors hover:border-primary" />
    <span class="mt-1 block truncate">{{ label }}</span>
  </button>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Layer } from './model'
import { prepare, paint } from './render'
const props = defineProps<{ label: string; layers: Layer[] }>()
const canvas = ref<HTMLCanvasElement>()
watch([canvas, () => props.layers], async ([el, layers], _, onCleanup) => {
  if (!el) return
  let cancelled = false
  onCleanup(() => { cancelled = true })
  try {
    const logos = await prepare(layers)
    if (cancelled) return
    el.width = 264
    paint(el.getContext('2d')!, layers, { width: 1320, height: 820 }, logos)
  } catch { /* The editor reports missing template resources when applied. */ }
})
</script>
