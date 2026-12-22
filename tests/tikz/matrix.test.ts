import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { PANELS } from '../../src/lib/panels/registry'
import { findOverlaps, fraction, layoutFigure, outside, type FigureLayout } from '../../src/lib/tikz/layout'
import { parseModels, tikzFiles } from '../../src/lib/tikz/zip'
import { resolveOptions, TARGETS, type TargetName } from '../../src/lib/tikz/options'
import type { PlotModel } from '../../src/lib/tikz/model'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { num, str } from '../../src/lib/transforms/table'
import { zipSource } from '../unit/helpers'

const IN = resolve('test-results/tikz')
const OUT = resolve('test-results/tikz-matrix')
const BUNDLES = ['synthetic', 'synthetic-none', 'synthetic-softplus', 'v1.1-synthetic-l6']
const targets = Object.keys(TARGETS) as TargetName[]
const prov = { bundleIds: ['tfopt-test'], commits: ['TFOpt test'], panelId: '', viewerVersion: 'test', exportDate: 'test' }

if (!existsSync(IN)) throw new Error('test-results/tikz is missing: run the e2e test tests/e2e/tikz.spec.ts first')
for (const b of BUNDLES) rmSync(`${OUT}/${b}`, { recursive: true, force: true })

const panelsOf = (b: string) => readdirSync(`${IN}/${b}`)
const modelsOf = (b: string, id: string): PlotModel[] => parseModels(readFileSync(`${IN}/${b}/${id}/model.json`, 'utf8'))

/** Position (mm in the figure) of a data value of plot `i`. */
function place(models: PlotModel[], l: FigureLayout, x: number, y: number, i = 0): [number, number] {
  const m = models[i]
  const p = l.panels[i]
  const fx = fraction(m.x, p.x.domain, x)
  const fy = fraction(m.y, p.y.domain, y)
  return [p.box.x + (m.x.reverse ? 1 - fx : fx) * p.box.w, p.box.y + p.box.h - (m.y.reverse ? 1 - fy : fy) * p.box.h]
}

/** Values read from the bundle itself (not from the export) that must appear in the compiled PDF. */
const PROBES: Record<string, (b: LoadedBundle, m: PlotModel[]) => Promise<[number, number][]>> = {
  'act-lines': async (b) => {
    const t = await b.table('tf_activity')
    const T = num(t, 'time')
    const A = num(t, 'activity')
    return [...T.keys()].filter((i) => Number.isFinite(A[i])).slice(0, 4).map((i) => [T[i], A[i]])
  },
  'ctl-load': async (b, m) => {
    const t = await b.table('regulatory_load')
    const K = str(t, 'tf')
    const L = num(t, 'total_load_auc_abs')
    const cats = m[0].y.categories!
    // the end of the bar: (value, row ± half bar width)
    return [...L.keys()].filter((i) => Number.isFinite(L[i]) && L[i] !== 0 && cats.includes(K[i]!)).slice(0, 3).map((i) => [L[i], cats.indexOf(K[i]!) - 0.4])
  },
  'ctl-breadth-load': async (b) => {
    const t = await b.table('regulatory_load')
    const N = num(t, 'n_targets')
    const L = num(t, 'total_load_auc_abs')
    return [...L.keys()].filter((i) => Number.isFinite(L[i])).slice(0, 3).map((i) => [N[i], L[i]])
  },
}

describe('every panel of the registry was exported', () => {
  it('has a plot export for each panel with a plot', () => {
    const missing = PANELS.map((p) => p.id).filter((id) => id !== 'diag-other' && !panelsOf('synthetic').includes(id))
    expect(missing).toEqual([])
  })
})

describe.each(BUNDLES)('%s', (bundle) => {
  it('has no overlapping or clipped labels at any target and base size', () => {
    const bad: string[] = []
    for (const id of panelsOf(bundle)) {
      const models = modelsOf(bundle, id)
      for (const target of targets)
        for (const basePt of [8, 9, 10, 11] as const) {
          const l = layoutFigure(models, resolveOptions(undefined, { target, basePt }))
          const where = `${id} ${target} ${basePt}pt`
          for (const [a, b] of findOverlaps(l)) bad.push(`${where}: ${a.kind} “${a.text}” / ${b.kind} “${b.text}”`)
          for (const b of outside(l)) bad.push(`${where}: outside ${b.kind} “${b.text}”`)
          for (const b of l.labels) if (b.pt < 6) bad.push(`${where}: ${b.pt} pt “${b.text}”`)
          // networks: every node keeps its name
          models.forEach((m, i) => {
            if (m.x.kind !== 'hidden') return
            const wanted = m.layers.reduce((n, q) => n + (q.type === 'text' ? q.items.length : 0), 0)
            if (l.panels[i].texts.length !== wanted) bad.push(`${where}: dropped “${wanted - l.panels[i].texts.length} node labels”`)
          })
        }
    }
    // one line per panel and kind of problem, to read the whole picture at once
    const summary = [...new Map(bad.map((s) => [s.replace(/ (single|double|a4portrait|a4landscape|slide|custom) \d+pt/, '').replace(/“.*/, ''), s])).values()]
    expect(summary.slice(0, 40), `${bad.length} problems`).toEqual([])
  })

  it('writes the files to compile, with probe points from the bundle', async () => {
    const b = await LoadedBundle.open(zipSource(bundle.replace('v1.1-', 'v1.1/')))
    const full = bundle === 'synthetic'
    for (const id of panelsOf(bundle)) {
      const models = modelsOf(bundle, id)
      const preset = PANELS.find((p) => p.id === id)!.tikz
      const variants: [TargetName, 8 | 11][] = full ? [...targets.map((t) => [t, 8] as [TargetName, 8]), ['single', 11]] : [['single', 8]]
      for (const [target, basePt] of variants) {
        const options = resolveOptions(preset, { target, basePt })
        const files = tikzFiles(models, { id, title: id, caption: 'Test export.', report: undefined }, options, preset, { ...prov, panelId: id })
        const dir = `${OUT}/${bundle}/${id}/${target}-${basePt}`
        for (const [k, v] of Object.entries(files)) {
          mkdirSync(dirname(`${dir}/${k}`), { recursive: true })
          writeFileSync(`${dir}/${k}`, v)
        }
        const l: FigureLayout = JSON.parse(files['layout.json'] as string)
        const probe = PROBES[id]
        const points = probe ? (await probe(b, models)).map(([x, y]) => place(models, l, x, y)) : []
        if (probe) expect(points.length, id).toBeGreaterThan(0)
        const stem = id.replace(/[^A-Za-z0-9]+/g, '-')
        writeFileSync(`${dir}/check.json`, JSON.stringify({ tex: `${stem}-standalone.tex`, width: l.width, height: l.height, points }))
      }
    }
  })
})
