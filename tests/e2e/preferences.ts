import { expect, type Page } from '@playwright/test'

export async function changeSetting(page: Page, action: () => Promise<unknown>) {
  await page.getByTestId('settings').click()
  await action()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
}

export function language(page: Page, choice: 'en' | 'zh-CN' | 'system') {
  return changeSetting(page, () => page.getByTestId('settings-language').selectOption(choice))
}

export function darkMode(page: Page) {
  return changeSetting(page, () => page.getByTestId('theme-dark').click())
}
