import { h } from 'vue'
import { i18n } from '@/i18n'

// A separate flex item lets the label truncate while the arrow keeps its width.
// Chromium clones option markup on selection, so refresh the clone on translation.
export const SelectValue = () => h('button', { type: 'button', 'aria-hidden': true }, [
  h('selectedcontent', { key: i18n.global.locale.value }),
])
