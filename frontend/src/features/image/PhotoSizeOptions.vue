<template>
  <SelectValue />
  <option value="">{{ t('common.custom') }}</option>
  <option v-for="size in photoSizePresets" :key="size.id" :value="size.id" :aria-label="formatPhotoSizeLabel(size)">
    <span>{{ t('photos.' + size.id) }}</span>
    <span class="photo-dimensions">{{ size.widthPx }}×{{ size.heightPx }} px · {{ size.widthMm }}×{{ size.heightMm }} mm</span>
  </option>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { SelectValue } from '@/components/SelectValue'
import { photoSizePresets, formatPhotoSizeLabel } from './photoSizes'

const { t } = useI18n()
</script>
