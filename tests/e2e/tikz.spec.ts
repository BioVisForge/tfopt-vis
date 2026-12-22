import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { APP, PANEL_SECTIONS, goSection, openZip, waitVerified, watchErrors, watchNetwork } from './helpers'

// TikZ export through the real UI, offline from file://. The exported files of every panel are kept in
// test-results/tikz/ for tests/tikz (overlaps at every target, LaTeX compilation).
for (const bundle of ['synthetic', 'synthetic-none', 'synthetic-softplus', 'v1.1/synthetic-l6']) {
  test(`every panel of ${bundle} exports as TikZ`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'collected once')
    test.setTimeout(600_000)
    const errors = watchErrors(page)
    const network = watchNetwork(page)
    await page.goto(APP)
    await openZip(page, bundle)
    await waitVerified(page)
    const failures: string[] = []
    let count = 0
    for (const section of PANEL_SECTIONS) {
      await goSection(page, section)
      const ids = await page.locator('[data-panel][data-available=true]').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel')!))
      for (const id of ids) {
        if (id === 'diag-other') continue // tables only: no plot
        const card = page.locator(`[data-panel="${id}"]`)
        await card.scrollIntoViewIfNeeded()
        await expect(card.locator('.loading')).toHaveCount(0, { timeout: 30_000 })
        await card.locator('[data-testid=panel-menu]').click()
        const dl = page.waitForEvent('download', { timeout: 60_000 })
        await card.locator('[data-testid=export-tikz]').click()
        try {
          const files = unzipSync(new Uint8Array(readFileSync((await (await dl).path())!)))
          for (const [k, v] of Object.entries(files)) {
            const p = resolve(`test-results/tikz/${bundle.replace('/', '-')}/${id}/${k}`)
            mkdirSync(dirname(p), { recursive: true })
            writeFileSync(p, v)
          }
          count++
        } catch {
          failures.push(`${id}: ${await page.locator('.toast').textContent().catch(() => '?')}`)
        }
      }
    }
    expect(failures).toEqual([])
    expect(count).toBeGreaterThan(30)
    expect(errors).toEqual([])
    expect(network).toEqual([])
  })
}

test('the dialog shows computed defaults, a live preview, overrides and reproducible settings', async ({ page }) => {
  test.setTimeout(180_000)
  const network = watchNetwork(page)
  await page.goto(APP + '#/activity')
  await openZip(page, 'synthetic')
  await waitVerified(page)
  const card = page.locator('[data-panel="act-heatmap"]')
  await card.scrollIntoViewIfNeeded()
  await expect(card.locator('.loading')).toHaveCount(0, { timeout: 30_000 })
  await card.locator('[data-testid=panel-menu]').click()
  await card.locator('[data-testid=export-dialog]').click()
  const dlg = page.locator('[data-testid=export-dialog-el]')
  await dlg.locator('[data-testid=fmt-png]').uncheck()
  await dlg.locator('[data-testid=fmt-pdf]').uncheck()
  await dlg.locator('[data-testid=fmt-tikz]').check()
  await expect(dlg.locator('[data-testid=tikz-preview] svg')).toBeVisible({ timeout: 30_000 })
  await expect(dlg.locator('[data-testid=tikz-size]')).toContainText('85 ×')
  await expect(dlg.locator('[data-testid=tikz-tickPt]')).toHaveAttribute('placeholder', '7')
  await dlg.locator('[data-testid=tikz-target]').selectOption('double')
  await dlg.locator('[data-testid=tikz-base]').selectOption('10')
  await expect(dlg.locator('[data-testid=tikz-size]')).toContainText('178 ×')
  await expect(dlg.locator('[data-testid=tikz-tickPt]')).toHaveAttribute('placeholder', '9')
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), dlg.locator('[data-testid=export-run]').click()])
  const files = unzipSync(new Uint8Array(readFileSync((await dl.path())!)))
  const stem = Object.keys(files).find((k) => k === 'act-heatmap.tex')!
  const tex = new TextDecoder().decode(files[stem])
  expect(tex).toContain('% tfopt-vis-tikz-settings: {')
  expect(tex).toContain('"target":"double"')
  expect(tex).toContain('"basePt":10')
  expect(network).toEqual([])
})
