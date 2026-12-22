import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { watchErrors } from './helpers'

// Adapted from kinopt-vis tests/e2e/pages.spec.ts (see NOTICE). The Pages build (npm run build → dist/) served over HTTP: the demo buttons load the synthetic bundles from the
// site's own origin, and nothing else is requested.
const ROOT = resolve('dist')
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.zip': 'application/zip', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' }
let server: Server
let base = ''

test.beforeAll(async () => {
  test.skip(!existsSync(join(ROOT, 'index.html')), 'run npm run build first')
  server = createServer((req, res) => {
    const p = join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/\/$/, '/index.html'))
    if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
})
test.afterAll(() => server?.close())

// a fresh page per bundle: leaving a page that is still loading makes Firefox report aborted requests
for (const [demo, shown, text] of [['synthetic', 'ov-transform', 'clip'], ['synthetic-0.3.0', 'ov-network', 'Scores are not used as weights']])
  test(`the Pages demo opens ${demo} from its own origin and requests nothing else`, async ({ page }) => {
    const errors = watchErrors(page)
    const foreign: string[] = []
    page.on('request', (r) => {
      if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) foreign.push(r.url())
    })
    await page.goto(base)
    await page.click(`[data-testid="demo-${demo}"]`)
    await expect(page.locator('[data-testid=verify-badge][data-state=verified]')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator(`[data-testid=${shown}]`)).toContainText(text)
    expect(foreign).toEqual([])
    expect(errors).toEqual([])
  })
