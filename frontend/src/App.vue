<template>
  <div :class="{ dark: isDark }" class="h-full overflow-hidden">
    <div class="h-full flex flex-col bg-background text-gray-900 dark:text-gray-100 transition-colors">
      <!-- On macOS the traffic-light buttons (close/minimise/fullscreen) float over
           the window at x≈16 and span ~74 px. Add left padding so they don't overlap. -->
      <nav
        class="flex h-[61px] shrink-0 items-center justify-between border-b bg-card pr-2 sm:pr-4 select-none"
        :class="isMacOS ? 'pl-24' : 'pl-3 sm:pl-5'"
        style="-webkit-app-region: drag"
      >
        <RouterLink draggable="false" to="/" style="-webkit-app-region: no-drag" class="flex items-center gap-2 rounded-lg text-lg font-semibold tracking-tight text-foreground">
          <span class="size-8 bg-[url('@/assets/icon.png')] bg-contain" aria-hidden="true"></span>
          <span class="max-sm:sr-only">PicPress Media</span>
        </RouterLink>
        <div class="flex items-center gap-1" style="-webkit-app-region: no-drag">
          <div class="segments" :style="{ '--index': activeIndex }">
            <RouterLink
              v-for="(item, index) in navigation"
              :key="item.to"
              :to="item.to"
              draggable="false"
              :title="t(item.label)"
              class="flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium max-sm:w-11 max-sm:px-2"
              :class="index === activeIndex
                ? 'text-blue-700 dark:text-blue-300'
                : 'text-gray-600 hover:bg-accent hover:text-foreground dark:text-gray-300'"
            >
              <component :is="item.icon" class="size-4" aria-hidden="true" />
              <span class="max-sm:sr-only">{{ t(item.label) }}</span>
            </RouterLink>
          </div>
          <span class="mx-1 h-5 border-l" aria-hidden="true"></span>
          <SettingsDialog />
        </div>
      </nav>
      <div class="flex-1 overflow-y-auto">
        <RouterView class="page" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Image, Images, Video } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import SettingsDialog from '@/features/settings/SettingsDialog.vue'
import { isDark } from '@/features/settings/appearance'
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

const { t } = useI18n()

const navigation = [
  { to: '/', label: 'nav.image', icon: Image },
  { to: '/batch', label: 'nav.batch', icon: Images },
  { to: '/video', label: 'nav.video', icon: Video },
]

const route = useRoute()
const activeIndex = computed(() => Math.max(0, navigation.findIndex(item => item.to === route.path)))

// Detect macOS inside Electron (traffic-light buttons need extra nav padding)
const isMacOS =
  typeof window !== 'undefined' &&
  !!(window as unknown as { electronAPI?: unknown }).electronAPI &&
  navigator.userAgent.toLowerCase().includes('mac')
</script>
