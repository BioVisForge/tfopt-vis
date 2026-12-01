import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { APP, openZip, waitVerified, bundleId, watchErrors, watchNetwork } from './helpers'

// Run comparison (adapted from kinopt-vis tests/e2e/compare.spec.ts, see NOTICE).
test('compare clip vs none: runs, config difference, figures, CSV and HTML report', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  const net = watchNetwork(page)
  await page.goto(APP)
  await openZip(page, 'synthetic', 'synthetic-none')
  await waitVerified(page)
  await page.click('[data-testid=tab-compare]')
  await expect(page.locator('[data-testid=compare-ready]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-testid=compare-runs]')).toContainText(bundleId('synthetic'))
  await expect(page.locator('[data-testid=compare-runs]')).toContainText(bundleId('synthetic-none'))
  await expect(page.locator('[data-testid=compare-runs]')).toContainText('aligned')
  await expect(page.locator('[data-testid=compare-config]')).toContainText('prediction_transform')
  for (const f of ['objectives', 'weights', 'fit', 'knockouts']) expect(await page.locator(`[data-figure=${f}] svg circle, [data-figure=${f}] svg path`).count(), f).toBeGreaterThan(3)
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=compare-csv]')])
  const text = readFileSync((await csv.path())!, 'utf8')
  expect(text).toContain('# tfopt-vis run comparison')
  expect(text).toContain('weight_alpha')
  expect(text).toContain('knockout_delta_auc')
  const [rep] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=compare-report]')])
  const html = readFileSync((await rep.path())!, 'utf8')
  expect(html).toContain('TFOpt run comparison')
  expect((html.match(/<svg/g) ?? []).length).toBeGreaterThanOrEqual(4)
  expect(errors).toEqual([])
  expect(net).toEqual([])
})

test('a third open bundle is overlaid on the compared target fit', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto(APP)
  await openZip(page, 'synthetic', 'synthetic-none', 'synthetic-softplus')
  await waitVerified(page)
  await page.click('[data-testid=tab-compare]')
  await expect(page.locator('[data-testid=compare-ready]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-figure=fit]')).toContainText('synthetic-softplus.tfopt.zip')
})
