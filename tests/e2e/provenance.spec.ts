import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { APP, openZip, waitVerified, goSection, renderSectionPanels, watchErrors, watchNetwork, PANEL_SECTIONS } from './helpers'

// What schema 1.1 adds (TFOpt 0.3.0).
test('overview, inputs, network and weights of a 1.1 bundle', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(APP)
  await openZip(page, 'v1.1/synthetic-l6')
  await waitVerified(page)
  await expect(page.locator('[data-testid=ov-network]')).toContainText('Scores are not used as weights')
  await expect(page.locator('[data-testid=network-limit]')).toHaveCount(0)
  await expect(page.locator('[data-testid=ov-units]')).toContainText('linear_fc')
  await expect(page.locator('[data-testid=ov-inputs]')).toContainText('as given')
  await page.locator('[data-testid=ov-files] summary').click()
  await expect(page.locator('[data-testid=ov-files]')).toContainText('provenance/General/multistart_summary.csv')
  await goSection(page, 'inputs')
  await renderSectionPanels(page)
  await expect(page.locator('[data-testid=not-mapped]')).toContainText('NOT_MAPPED')
  await goSection(page, 'weights')
  await expect(page.locator('[data-testid=weight-signs]')).toContainText('it has no sign')
  await goSection(page, 'network')
  await renderSectionPanels(page)
  await expect(page.locator('[data-panel=net-graph]')).toContainText('records a sign for 3 of 7 edges')
  expect(errors).toEqual([])
})

test('a network by reference is explained and its licence is in the exports', async ({ page }) => {
  await page.goto(APP)
  await openZip(page, 'v1.1/synthetic-reference')
  await waitVerified(page)
  await expect(page.locator('[data-testid=network-limit]')).toHaveText(['non-commercial use only', 'no redistribution'])
  await expect(page.locator('[data-testid=network-storage]')).toContainText('on purpose')
  await goSection(page, 'inputs')
  await renderSectionPanels(page)
  await expect(page.locator('[data-testid=excluded-edges]')).toContainText('stored by reference')
  const card = page.locator('[data-panel=in-degree]')
  for (const f of ['csv', 'svg']) {
    await card.locator('[data-testid=panel-menu]').click()
    const [d] = await Promise.all([page.waitForEvent('download'), card.locator(`[data-testid=export-${f}]`).click()])
    expect(readFileSync((await d.path())!, 'utf8')).toContain('no redistribution')
  }
  // the CSV buttons outside the panel menu
  await goSection(page, 'control')
  await renderSectionPanels(page)
  const save = async (click: Promise<void>) => readFileSync((await (await Promise.all([page.waitForEvent('download'), click]))[0].path())!, 'utf8')
  const ko = await save(page.getByRole('button', { name: 'Download the selected cells (CSV)' }).click())
  expect(ko).toContain('no redistribution')
  expect(ko).toContain('tf,tf_gene,mrna,mrna_gene')
  await goSection(page, 'whatif')
  await expect(page.locator('[data-testid=whatif-scale]')).toContainText('penalty scale recorded')
  expect(await save(page.click('[data-testid=whatif-csv]'))).toContain('no redistribution')
})

test('a study run shows its name, condition and sheets', async ({ page }) => {
  await page.goto(APP)
  await openZip(page, 'v1.1/synthetic-study')
  await waitVerified(page)
  await expect(page.locator('[data-testid=ov-study]')).toContainText('synthetic-study')
  await expect(page.locator('[data-testid=ov-units]')).toContainText('phospho (sheet phospho)')
})

test('comparing loss versions warns', async ({ page }) => {
  await page.goto(APP)
  await openZip(page, 'synthetic-l2', 'v1.1/synthetic-l5')
  await waitVerified(page)
  await page.click('[data-testid=tab-compare]')
  await expect(page.locator('[data-testid=compare-warning]')).toHaveCount(3, { timeout: 60_000 })
  await expect(page.locator('[data-testid=compare-warning]').first()).toContainText('not comparable')
})

for (const theme of ['light', 'dark'] as const)
  test(`axe on a 1.1 bundle (${theme})`, async ({ page, browserName }) => {
    test.setTimeout(240_000)
    if (browserName === 'firefox') await page.addInitScript(() => delete (Element.prototype as any).ariaLabelledByElements)
    const net = watchNetwork(page)
    await page.goto(APP)
    await page.evaluate((t) => localStorage.setItem('tov.theme', t), theme)
    await page.reload()
    await openZip(page, 'v1.1/synthetic-l6', 'v1.1/synthetic-reference')
    await waitVerified(page)
    for (const s of ['overview', ...PANEL_SECTIONS]) {
      await goSection(page, s)
      if (s !== 'overview') await renderSectionPanels(page)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.svelteplot svg').analyze()
      expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${s}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([])
    }
    expect(net).toEqual([])
  })
