import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { APP, openZip, waitVerified, goSection, renderSectionPanels, PANEL_SECTIONS, watchErrors, watchNetwork } from './helpers'

// Every section and panel, axe in light and dark. Adapted from kinopt-vis tests/e2e/{viewer,ui}.spec.ts (see NOTICE).
test('every panel section renders each panel or says why not, without network or console errors', async ({ page }) => {
  test.setTimeout(240_000)
  const errors = watchErrors(page)
  const net = watchNetwork(page)
  await page.goto(APP)
  await openZip(page, 'synthetic')
  await waitVerified(page)
  for (const s of PANEL_SECTIONS) {
    await goSection(page, s)
    await expect(page.locator(`[data-testid=nav-${s}]`)).toHaveAttribute('aria-current', 'page')
    for (const p of await renderSectionPanels(page)) {
      if (p.available) { if (p.id !== 'diag-other') expect(p.marks, `${p.id} has marks`).toBeGreaterThan(3) }
      else expect(p.text, `${p.id} gives a reason`).toMatch(/Not available\.\s+\S/)
    }
  }
  expect(errors, errors.join('\n')).toEqual([])
  expect(net, net.join('\n')).toEqual([])
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: no serious or critical violations on any section (${theme})`, async ({ page, browserName }) => {
    test.setTimeout(240_000)
    // Playwright's Firefox segfaults when axe-core reads ariaLabelledByElements (see phoskintime-vis decision 0004).
    if (browserName === 'firefox') await page.addInitScript(() => delete (Element.prototype as any).ariaLabelledByElements)
    await page.goto(APP)
    await page.evaluate((t) => localStorage.setItem('tov.theme', t), theme)
    await page.reload()
    await openZip(page, 'synthetic', 'synthetic-none')
    await waitVerified(page)
    for (const s of ['overview', ...PANEL_SECTIONS, 'compare', 'whatif']) {
      await goSection(page, s)
      if (s === 'compare') await expect(page.locator('[data-testid=compare-ready]')).toBeVisible({ timeout: 60_000 })
      else if (s === 'whatif') await expect(page.locator('[data-testid=whatif-check]')).toBeVisible({ timeout: 60_000 })
      else if (s !== 'overview') await renderSectionPanels(page)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.svelteplot svg').analyze()
      const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(bad.map((v) => `${s}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([])
    }
  })
}

test('deep link restores section and context; the target selector updates the URL', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(APP + '#/fit?target=G3&tf=TFC')
  await openZip(page, 'synthetic')
  await waitVerified(page)
  await expect(page.locator('main h1')).toHaveText('Fit quality')
  await expect(page.locator('[data-testid=ctx-current]')).toHaveText('G3')
  await expect(page.locator('[data-testid=ctx-tf]')).toHaveValue('TFC')
  await page.fill('[data-testid=ctx-target]', 'G2')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/target=G2/)
  await page.selectOption('[data-testid=ctx-tf]', 'TFB')
  await expect(page).toHaveURL(/tf=TFB/)
  expect(errors).toEqual([])
})
