// Sizes of a real run (the test bundles are tiny): written next to the panel exports, so check-tikz compiles them
// with pdflatex and lualatex too. Synthetic numbers only.
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { findOverlaps, outside, type FigureLayout } from '../../src/lib/tikz/layout'
import { resolveOptions, type TargetName } from '../../src/lib/tikz/options'
import { tikzFiles } from '../../src/lib/tikz/zip'
import type { PlotModel } from '../../src/lib/tikz/model'

const OUT = resolve('test-results/tikz-matrix/stress')
const names = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i}_LONG_NAME`)
const axis = (categories: string[], reverse = false) => ({ kind: 'band' as const, label: '', domain: [-0.5, categories.length - 0.5] as [number, number], categories, reverse, constant: 1 })
const linear = (label: string, domain: [number, number]) => ({ kind: 'linear' as const, label, domain, reverse: false, constant: 1 })
const base = { title: '', grid: { x: false, y: false }, legend: [], square: false }

const heat = (nx: number, ny: number): PlotModel => ({
  ...base,
  x: axis(names(nx, 'K')),
  y: axis(names(ny, 'SITE'), true),
  layers: [{ type: 'cells', cells: Array.from({ length: nx * ny }, (_, i) => ({ x: i % nx, y: Math.floor(i / nx), value: Math.sin(i) })) }],
  colorbar: { min: -1, max: 1, label: 'effect', diverging: true, reverse: false },
})
const lines = (n: number, points: number): PlotModel => ({
  ...base,
  x: linear('Time (min)', [0, points - 1]),
  y: linear('Activity a_k(t)', [-1, 1]),
  layers: Array.from({ length: n }, (_, k) => ({ type: 'line' as const, pts: Array.from({ length: points }, (_, i) => [i, Math.sin(i / 50 + k)]), color: '#0072B2', width: 1, opacity: 1 })),
})
const scatter = (n: number): PlotModel => ({
  ...base,
  x: linear('Observed', [0, 1]),
  y: linear('Estimated', [0, 1]),
  layers: [{ type: 'marks', pts: Array.from({ length: n }, (_, i) => [(i % 997) / 997, (i % 991) / 991]), color: '#0072B2', mark: '*', size: 3, opacity: 1 }],
})

const CASES: [string, PlotModel][] = [
  ['heatmap-100x150', heat(100, 150)],
  ['lines-200x100', lines(200, 100)],
  ['lines-1x100000', lines(1, 100_000)],
  ['scatter-50000', scatter(50_000)],
  ['segments-5000', { ...base, x: linear('x', [0, 99]), y: linear('y', [0, 1]), layers: [{ type: 'segments', rows: Array.from({ length: 5000 }, (_, k) => [[0, (k % 100) / 100], [99, ((k * 7) % 100) / 100], [NaN, NaN]]).flat(), color: '#888888', width: 0.6, opacity: 0.2 }] }],
]

describe('real-run sizes', () => {
  for (const [name, model] of CASES) {
    it(name, () => {
      for (const target of ['single', 'a4landscape'] as TargetName[]) {
        const files = tikzFiles([model], { id: name, title: name, caption: 'Stress case.', report: undefined }, resolveOptions(undefined, { target }), undefined, { bundleIds: ['tfopt-stress'], commits: ['TFOpt test'], panelId: name, viewerVersion: 'test', exportDate: 'test' })
        const l: FigureLayout = JSON.parse(files['layout.json'] as string)
        expect(findOverlaps(l)).toEqual([])
        expect(outside(l)).toEqual([])
        const dir = `${OUT}/${name}/${target}`
        for (const [k, v] of Object.entries(files)) {
          mkdirSync(dirname(`${dir}/${k}`), { recursive: true })
          writeFileSync(`${dir}/${k}`, v)
        }
        writeFileSync(`${dir}/check.json`, JSON.stringify({ tex: `${name}-standalone.tex`, width: l.width, height: l.height, points: [] }))
      }
    })
  }
})
