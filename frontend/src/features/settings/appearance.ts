import { computed, ref, watch } from 'vue'
import { usePreferredDark } from '@vueuse/core'

type Appearance = 'auto' | 'light' | 'dark'
function savedTheme(): Appearance {
  try {
    const value = localStorage.getItem('theme')
    if (value === 'light' || value === 'dark') return value
  } catch { /* Storage can be disabled. */ }
  return 'auto'
}

export const theme = ref<Appearance>(savedTheme())
const systemDark = usePreferredDark()
export const isDark = computed(() => theme.value === 'auto' ? systemDark.value : theme.value === 'dark')
watch(isDark, dark => document.documentElement.classList.toggle('dark', dark), { immediate: true })
watch(theme, value => {
  try { localStorage.setItem('theme', value) } catch { /* Keep this session's choice. */ }
})
