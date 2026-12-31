<template>
  <ul class="space-y-1">
    <li v-for="node in nodes" :key="node.path">
      <div class="flex items-center gap-1">
        <Button size="icon-xs" variant="ghost" v-if="node.children.length" :aria-label="`${t(collapsed.has(node.path) ? 'batch.expand' : 'batch.collapse')} ${node.name}`" :aria-expanded="!collapsed.has(node.path)" @click="toggle(node.path)"><ChevronRight class="transition-transform" :class="{ 'rotate-90': !collapsed.has(node.path) }" /></Button>
        <span v-else class="w-6 shrink-0"></span>
        <Button size="sm" class="flex-1 min-w-0 justify-start text-left text-sm truncate" :variant="selected === node.path ? 'secondary' : 'ghost'" :title="node.path" :aria-current="selected === node.path ? 'true' : undefined" @click="$emit('select', node.path)">{{ node.name }}</Button>
      </div>
      <FolderTree v-if="node.children.length && !collapsed.has(node.path)" class="swap ml-3 border-l border-gray-200 dark:border-gray-700" :nodes="node.children" :selected="selected" @select="$emit('select', $event)" />
    </li>
  </ul>
</template>
<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { ref } from 'vue'
import type { FolderNode } from './folderTree'

const { t } = useI18n()
defineProps<{ nodes: FolderNode[]; selected: string | null }>()
defineEmits<{ select: [path: string] }>()
const collapsed = ref(new Set<string>())
function toggle(path: string) {
  if (collapsed.value.has(path)) collapsed.value.delete(path)
  else collapsed.value.add(path)
}
</script>
