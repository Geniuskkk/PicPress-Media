<template>
  <div :class="{ dark: isDark }" class="h-full overflow-hidden">
    <div class="h-full flex flex-col bg-background text-gray-900 dark:text-gray-100 transition-colors">
      <!-- On macOS the traffic-light buttons (close/minimise/fullscreen) float over
           the window at x≈16 and span ~74 px. Add left padding so they don't overlap. -->
      <nav
        class="shrink-0 border-b border-gray-200 dark:border-gray-700 h-[61px] flex items-center justify-between"
        :class="isMacOS ? 'pl-24 pr-4' : 'px-4'"
        style="-webkit-app-region: drag; user-select: none;"
      >
        <RouterLink to="/" style="-webkit-app-region: no-drag" class="flex items-center gap-2 font-bold text-lg text-blue-600 dark:text-blue-400">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
          PicPress Media
        </RouterLink>
        <div class="flex items-center gap-1.5" style="-webkit-app-region: no-drag">
          <RouterLink to="/" class="text-sm text-gray-600 dark:text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400">{{ t('nav.image') }}</RouterLink>
          <RouterLink to="/batch" class="text-sm text-gray-600 dark:text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400">{{ t('nav.batch') }}</RouterLink>
          <RouterLink to="/video" class="text-sm text-gray-600 dark:text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400">{{ t('nav.video') }}</RouterLink>
          <SettingsDialog />
        </div>
      </nav>
      <div class="flex-1 overflow-y-auto">
        <RouterView />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SettingsDialog from '@/features/settings/SettingsDialog.vue'
import { isDark } from '@/features/settings/appearance'
import { RouterLink, RouterView } from 'vue-router'

const { t } = useI18n()

// Detect macOS inside Electron (traffic-light buttons need extra nav padding)
const isMacOS =
  typeof window !== 'undefined' &&
  !!(window as unknown as { electronAPI?: unknown }).electronAPI &&
  navigator.userAgent.toLowerCase().includes('mac')
</script>
