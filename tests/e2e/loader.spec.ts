import { test, expect } from '@playwright/test'
import { APP, openZip, openFolder, waitVerified, watchErrors, watchNetwork, bundleId } from './helpers'

// Loading, verification and refusals. Adapted from kinopt-vis tests/e2e/viewer.spec.ts (see NOTICE); the walk through
// every section joins it when the sections land.
for (const form of ['zip', 'folder'] as const) {
  test(`synthetic bundle opens as ${form}, verifies and shows its overview without network or errors`, async ({ page }) => {
    const errors = watchErrors(page)
    const net = watchNetwork(page)
    await page.goto(APP)
    if (form === 'zip') await openZip(page, 'synthetic')
    else await openFolder(page, 'synthetic')
    await waitVerified(page)
    await expect(page.locator('[data-testid=bundle-id]')).toHaveText(bundleId('synthetic'))
    await expect(page.locator('[data-testid=ov-transform]')).toHaveText('clip')
    await expect(page.locator('[data-testid=tile-starts]')).toContainText('4/4')
    await expect(page.locator('[data-testid=tile-r2]')).toContainText('1.000')
    await expect(page.locator('[data-testid=ov-counts]')).toContainText('target mRNAs')
    await expect(page.locator('[data-testid=ov-sources]')).toHaveText('2 protein, 1 mrna')
    await expect(page.locator('[data-testid=ov-model]')).toContainText('transform')
    await expect(page.locator('[data-testid=ov-param-order]')).toHaveCount(0)
    // the context defaults to the first target mRNA and TF (the bar itself is hidden on the overview)
    await expect(page).toHaveURL(/target=G1&tf=TFA/)
    expect(errors, errors.join('\n')).toEqual([])
    expect(net, net.join('\n')).toEqual([])
  })
}

test('tampered bundle is refused with the file named; "Open unverified" opens it with a banner', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(APP)
  await openZip(page, 'variants/tampered')
  const err = page.locator('[data-testid=load-error]')
  await expect(err).toHaveAttribute('data-kind', 'refused')
  await expect(err).toContainText('tables/knockout_effects.parquet')
  await expect(page.locator('[data-testid=bundle-header]')).toHaveCount(0)
  await err.locator('[data-testid=open-unverified]').click()
  await waitVerified(page, 'unverified')
  await expect(page.locator('[data-testid=unverified-banner]')).toBeVisible()
  await expect(page.locator('[data-testid=problem-list]')).toContainText('knockout_effects')
  expect(errors).toEqual([])
})

for (const [fx, text] of [
  ['variants/missing-listed-file', 'curve_similarity.parquet is listed in the manifest but absent'],
  ['variants/wrong-dtype', 'edge_weights.alpha'],
  ['variants/null-in-nonnullable', 'edge_weights.tf is not nullable'],
] as const) {
  test(`${fx} is refused with "Open unverified"`, async ({ page }) => {
    await page.goto(APP)
    await openZip(page, fx)
    const err = page.locator('[data-testid=load-error]')
    await expect(err).toHaveAttribute('data-kind', 'refused')
    await expect(err).toContainText(text)
    await expect(err.locator('[data-testid=open-unverified]')).toBeVisible()
  })
}

test('unlisted extra file: opens verified with a warning', async ({ page }) => {
  await page.goto(APP)
  await openZip(page, 'variants/unlisted-file')
  await waitVerified(page)
  await expect(page.locator('[data-testid=bundle-warning]')).toContainText('notes/extra.txt')
})

test('parameter vectors that disagree with their table are flagged on the overview', async ({ page }) => {
  await page.goto(APP)
  await openZip(page, 'variants/params-mismatch')
  await waitVerified(page)
  await expect(page.locator('[data-testid=ov-start-array]')).toContainText('differs from multistart_parameters')
})

for (const [fx, kind, text] of [
  ['variants/schema-2', 'unsupported-version', 'Unsupported bundle schema 2.0'],
  ['variants/schema-number', 'invalid-manifest', 'must be a string'],
  ['variants/core-missing', 'missing-core', 'edge_weights'],
] as const) {
  test(`${fx} is refused (${kind}) without an unverified option`, async ({ page }) => {
    await page.goto(APP)
    await openZip(page, fx)
    const err = page.locator('[data-testid=load-error]')
    await expect(err).toHaveAttribute('data-kind', kind)
    await expect(err).toContainText(text)
    await expect(err.locator('[data-testid=open-unverified]')).toHaveCount(0)
  })
}
