import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { APP, watchErrors, watchNetwork } from './helpers'

// The app shell without a bundle: offline, accessible, keyboard-driven. Adapted from kinopt-vis tests/e2e/ui.spec.ts.
test('the start page loads offline with no console errors', async ({ page }) => {
  const errors = watchErrors(page)
  const net = watchNetwork(page)
  await page.goto(APP)
  await expect(page.locator('[data-testid=open-zip]')).toBeAttached()
  await expect(page.getByText(/TFOpt run bundle/i).first()).toBeVisible()
  expect(net).toEqual([])
  expect(errors).toEqual([])
})

test('command palette opens with Ctrl+K and switches the theme', async ({ page }) => {
  await page.goto(APP)
  await page.keyboard.press('Control+k')
  await expect(page.locator('[data-testid=palette]')).toBeVisible()
  await page.fill('[data-testid=palette-input]', 'dark theme')
  await expect(page.locator('[data-testid=palette] [role=option][aria-selected=true]')).toContainText('dark theme')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: no serious or critical violations on the start page (${theme})`, async ({ page }) => {
    await page.goto(APP)
    await page.evaluate((t) => localStorage.setItem('tov.theme', t), theme)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  })
}
