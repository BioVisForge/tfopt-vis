import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { APP, openZip, waitVerified, goSection, renderSectionPanels, PANEL_SECTIONS, watchErrors } from './helpers'

// Schema 1.1: ids are drawn as gene symbols. In this fixture G3 and G4 share a symbol and G2 has none (tests/fixtures/SOURCE.md).
const FIXTURE = 'v1.1/synthetic-l6'
/** Ids drawn although a symbol should be: not site ids, "symbol (id)", nor G2 (no symbol) and T4 (excluded by TFOpt, no symbol recorded). */
const bareIds = (s: string) => s.replace(/Z9ZZ[TG]\d-[A-Z]-\d+-\w+/g, '').replace(/\w+ \(Z9ZZ[TG]\d\)/g, '').match(/.{0,30}Z9ZZ(T[123]|G[134]).{0,10}/g) ?? []

test('every panel draws gene symbols, not ids', async ({ page }) => {
  test.setTimeout(240_000)
  const errors = watchErrors(page)
  await page.goto(APP + '#/fit?target=Z9ZZG3&tf=Z9ZZT3')
  await openZip(page, FIXTURE)
  await waitVerified(page)
  await expect(page.locator('[data-testid=ctx-current]')).toHaveText('G3 (Z9ZZG3)')
  const bad: string[] = []
  let symbols = 0
  for (const s of PANEL_SECTIONS) {
    await goSection(page, s)
    await renderSectionPanels(page)
    for (const p of await page.locator('[data-panel]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-panel')!, text: [...e.querySelectorAll('svg text, p, h2, h3, h4, td, option, .color-legend, .symbol-legend, figure')].map((x) => x.textContent).join('\n') })))) {
      if (p.id === 'diag-other') continue // raw tables
      bad.push(...bareIds(p.text).map((x) => `${p.id}: ${x}`))
      if (/TF[ABC]|G1|G3/.test(p.text)) symbols++
    }
  }
  expect(bad).toEqual([])
  expect(symbols).toBeGreaterThan(25)
  expect(errors).toEqual([])
})

test('search by symbol or id; the URL keeps the id', async ({ page }) => {
  await page.goto(APP + '#/fit')
  await openZip(page, FIXTURE)
  await waitVerified(page)
  await page.fill('[data-testid=ctx-target]', 'Z9ZZG4')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/target=Z9ZZG4/)
  await page.fill('[data-testid=ctx-target]', 'g1')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/target=Z9ZZG1/)
  await expect(page.locator('[data-testid=ctx-current]')).toHaveText('G1 (Z9ZZG1)')
})

test('exports: SVG and TikZ show symbols, CSV has ids and symbols', async ({ page }) => {
  await page.goto(APP + '#/weights')
  await openZip(page, FIXTURE)
  await waitVerified(page)
  await goSection(page, 'weights')
  const card = page.locator('[data-panel=w-alpha-matrix]')
  await expect(card.locator('.loading')).toHaveCount(0)
  const get = async (fmt: string) => {
    await card.locator('[data-testid=panel-menu]').click()
    const [d] = await Promise.all([page.waitForEvent('download'), card.locator(`[data-testid=export-${fmt}]`).click()])
    return new Uint8Array(readFileSync((await d.path())!))
  }
  const text = (b: Uint8Array) => new TextDecoder().decode(b)
  const csv = text(await get('csv'))
  expect(csv).toMatch(/mrna,mrna_gene,tf,tf_gene/)
  expect(csv).toContain('Z9ZZG1,G1,Z9ZZT1,TFA')
  const svg = text(await get('svg')).replace(/<style[\s\S]*?<\/style>/g, '')
  expect(svg).toContain('TFA')
  expect(bareIds(svg.replace(/<[^>]*>/g, '\n'))).toEqual([])
  const zip = unzipSync(await get('tikz'))
  const tex = Object.entries(zip).filter(([k]) => k.endsWith('.tex')).map(([, v]) => text(v)).join('\n')
  expect(tex).toContain('TFA')
  expect(bareIds(tex)).toEqual([])
})

test('what-if and compare use the symbols', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  await page.goto(APP + '#/whatif?target=Z9ZZG4&tf=Z9ZZT2')
  await openZip(page, FIXTURE, 'v1.1/synthetic-l5')
  await waitVerified(page)
  await page.click('[data-testid=tab-compare]')
  await expect(page.locator('[data-testid=compare-ready]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-figure=weights]')).toContainText('α G1 ← TFA')
  expect(bareIds(await page.locator('main').innerText())).toEqual([])
  await page.evaluate(() => (location.hash = '#/whatif'))
  await expect(page.locator('[data-testid=whatif-check]')).toBeVisible({ timeout: 30_000 })
  await page.selectOption('[data-testid=whatif-kind]', 'tf-ko')
  await page.click('[data-testid=whatif-add]')
  await expect(page.locator('[data-testid=whatif-edits]')).toContainText(/knock out TF[ABC]/)
  expect(bareIds(await page.locator('main').innerText())).toEqual([])
  expect(errors).toEqual([])
})
