<template>
  <Dialog :open="open" @update:open="value => { if (!value) $emit('close') }">
    <DialogContent :show-close-button="false" :aria-describedby="undefined" class="max-h-[85vh] overflow-y-auto sm:max-w-[30rem]">
      <DialogHeader><DialogTitle>{{ title }}</DialogTitle></DialogHeader>
      <div class="dialog-body"><slot /></div>
      <DialogFooter><slot name="footer" /></DialogFooter>
    </DialogContent>
  </Dialog>
</template>
<script setup lang="ts">
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
defineProps<{ open: boolean; title: string }>()
defineEmits<{ close: [] }>()
</script>
