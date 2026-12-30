import { createI18n } from 'vue-i18n'
import { ref, watch } from 'vue'
import { en, zh } from './messages'

export type AppLocale = 'zh-CN' | 'en'
export type Language = AppLocale | 'system'
function initialLocale(): Language {
  try {
    const saved = localStorage.getItem('language')
    if (saved === 'zh-CN' || saved === 'en') return saved
  } catch { /* Use the system language when storage is unavailable. */ }
  return 'system'
}
export const language = ref<Language>(initialLocale())
function activeLocale(): AppLocale {
  if (language.value !== 'system') return language.value
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
}
export const i18n = createI18n({
  legacy: false,
  locale: activeLocale(),
  fallbackLocale: 'en',
  messages: { 'zh-CN': zh, en },
})
window.addEventListener('languagechange', () => { i18n.global.locale.value = activeLocale() })
export function setLocale(locale: Language) {
  language.value = locale
  i18n.global.locale.value = activeLocale()
  try { localStorage.setItem('language', locale) } catch { /* Switching still works in memory. */ }
}
watch(i18n.global.locale, locale => {
  window.electronAPI?.setUILocale?.(locale)
  document.documentElement.lang = locale
  document.title = i18n.global.t('app.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', i18n.global.t('app.description'))
}, { immediate: true })
