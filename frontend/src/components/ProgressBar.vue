<template>
  <div class="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
    <progress class="sr-only" :aria-label="label" :value="value" :max="max"
      :aria-valuenow="Math.floor(value)" :aria-valuemin="0" :aria-valuemax="max" />
    <div class="progress-fill h-full bg-primary" :style="{ transform: 'scaleX(' + fraction + ')' }" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ label: string; value: number; max?: number }>(), { max: 100 })
const fraction = computed(() => Math.max(0, Math.min(1, props.value / props.max)))
</script>
