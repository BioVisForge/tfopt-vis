import { test, expect } from '@playwright/test'
import { APP, openZip, waitVerified, watchErrors, watchNetwork } from './helpers'

// Adapted from kinopt-vis tests/e2e/whatif.spec.ts (see NOTICE).
test('what-if: baseline equals the bundle, knocking a TF out of a target, the scenario is in the URL', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  const net = watchNetwork(page)
  await page.goto(APP + '#/whatif?target=G2&tf=TFB')
  await openZip(page, 'synthetic')
  await waitVerified(page)
  await expect(page.locator('[data-testid=whatif-check]')).toBeVisible({ timeout: 30_000 })
  // the engine reproduces Estimated to rounding
  expect(Number(await page.locator('[data-testid=whatif-check]').innerText())).toBeLessThan(1e-12)
  await page.selectOption('[data-testid=whatif-kind]', 'edge-ko')
  await page.click('[data-testid=whatif-add]')
  await expect(page.locator('[data-testid=whatif-edits]')).toContainText('knock out TFB from G2')
  await expect(page).toHaveURL(/wi=/)
  const row = page.locator('[data-testid=whatif-table] tr', { hasText: 'G2' })
  await expect(row).toContainText(/\d/)
  expect(await page.locator('[data-figure=whatif-target] svg path, [data-figure=whatif-target] svg circle').count()).toBeGreaterThan(3)
  await expect(page.locator('[data-testid=whatif-fit]')).toContainText('objective')
  // the scenario survives a reload (shareable link)
  const url = page.url()
  await page.goto(url)
  await openZip(page, 'synthetic')
  await waitVerified(page)
  await expect(page.locator('[data-testid=whatif-edits]')).toContainText('knock out TFB from G2')
  // a transform change is an edit too
  await page.selectOption('[data-testid=whatif-kind]', 'transform')
  await page.click('[data-testid=whatif-add]')
  await expect(page.locator('[data-testid=whatif-edits]')).toContainText('transform none')
  expect(errors).toEqual([])
  expect(net).toEqual([])
})
