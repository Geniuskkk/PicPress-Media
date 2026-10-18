<template>
  <Slider :model-value="[modelValue]" :min="1" :max="100" :step="1" :disabled="disabled" :label="label" class="min-h-8" @update:model-value="update" />
</template>
<script setup lang="ts">
import { Slider } from '@/components/ui/slider'
defineProps<{ modelValue: number; disabled?: boolean; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()
function update(value: number[] | undefined) {
  if (value?.[0] !== undefined) emit('update:modelValue', value[0])
}
</script>
