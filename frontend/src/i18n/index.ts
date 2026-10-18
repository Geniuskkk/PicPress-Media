import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import { en, zh } from './messages'

export type AppLocale = 'zh-CN' | 'en'
function initialLocale(): AppLocale {
  try {
    const saved = localStorage.getItem('language')
    if (saved === 'zh-CN' || saved === 'en') return saved
  } catch { /* Use the system language when storage is unavailable. */ }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
}
export const i18n = createI18n({
  legacy: false,
  locale: initialLocale(),
  fallbackLocale: 'en',
  messages: { 'zh-CN': zh, en },
})
export function setLocale(locale: AppLocale) {
  i18n.global.locale.value = locale
  try { localStorage.setItem('language', locale) } catch { /* Switching still works in memory. */ }
}
watch(i18n.global.locale, locale => {
  window.electronAPI?.setUILocale?.(locale)
  document.documentElement.lang = locale
  document.title = i18n.global.t('app.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', i18n.global.t('app.description'))
}, { immediate: true })
