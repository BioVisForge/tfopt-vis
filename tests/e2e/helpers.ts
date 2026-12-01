import { expect, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { unzipSync } from 'fflate'

// Adapted from kinopt-vis tests/e2e/helpers.ts (see NOTICE).
export const APP = 'file://' + resolve('dist-single/index.html')
/** Committed fixtures written by TFOpt (tests/fixtures). */
export const FIX = (n: string) => resolve(`tests/fixtures/${n}.tfopt.zip`)

/** The fixture unzipped to a folder (for the folder input), once per run. */
export function folderOf(n: string): string {
  const out = resolve(`test-results/folders/${n}`)
  if (!existsSync(out)) {
    for (const [k, v] of Object.entries(unzipSync(new Uint8Array(readFileSync(FIX(n)))))) {
      if (k.endsWith('/')) continue
      const p = resolve(out, k)
      mkdirSync(dirname(p), { recursive: true })
      writeFileSync(p, v)
    }
  }
  return resolve(out, 'results.tfopt')
}

/** bundle_id of a fixture, read from its manifest (never hard-coded: the fixtures are regenerated). */
export function bundleId(n: string): string {
  const files = unzipSync(new Uint8Array(readFileSync(FIX(n))))
  const k = Object.keys(files).find((x) => x.endsWith('manifest.json'))!
  return JSON.parse(new TextDecoder().decode(files[k])).bundle_id
}

/** Collect console errors and page errors for the no-console-errors check. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

/** Every request that leaves the page's own file:, data: or blob: URLs (the runtime must stay offline). */
export function watchNetwork(page: Page): string[] {
  const out: string[] = []
  page.on('request', (r) => {
    const u = r.url()
    if (!/^(file|data|blob):/.test(u)) out.push(u)
  })
  return out
}

export async function openZip(page: Page, ...names: string[]) {
  await page.setInputFiles('[data-testid=open-zip]', names.map((n) => FIX(n)))
}

export async function openFolder(page: Page, name: string) {
  await page.setInputFiles('[data-testid=open-folder]', folderOf(name))
}

export async function waitVerified(page: Page, state = 'verified') {
  await expect(page.locator(`[data-testid=verify-badge][data-state=${state}]`).first()).toBeVisible({ timeout: 30_000 })
}

/** Every section of the sidebar (docs/design/MAPPING.md §9). */
export const SECTIONS = ['overview', 'inputs', 'fit', 'activity', 'weights', 'control', 'network', 'starts', 'diag', 'compare', 'whatif'] as const
export const PANEL_SECTIONS = ['inputs', 'fit', 'activity', 'weights', 'control', 'network', 'starts', 'diag'] as const

export async function goSection(page: Page, section: string) {
  await page.evaluate((h) => (location.hash = h), `#/${section}`)
  if (section === 'compare' || section === 'whatif') await expect(page.locator('main')).toBeVisible()
  else await expect(page.locator('main h1').first()).toBeVisible()
}

export async function renderSectionPanels(page: Page) {
  const ids = await page.locator('[data-panel]').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel')!))
  const out: { id: string; available: boolean; marks: number; text: string }[] = []
  for (const id of ids) {
    const loc = page.locator(`[data-panel="${id}"]`)
    await loc.scrollIntoViewIfNeeded()
    const available = (await loc.getAttribute('data-available')) === 'true'
    if (available) {
      await expect(loc).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 })
      await expect(loc.locator('.loading')).toHaveCount(0, { timeout: 30_000 })
      await page.waitForTimeout(100)
    }
    const marks = await loc.evaluate((el) => el.querySelectorAll('svg path, svg circle, svg rect, svg line, svg image, canvas').length)
    out.push({ id, available, marks, text: available ? '' : await loc.locator('[data-testid=not-available]').innerText() })
  }
  return out
}
