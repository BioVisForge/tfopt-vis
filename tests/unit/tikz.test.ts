import { describe, expect, it } from 'vitest'
import { tex, num } from '../../src/lib/tikz/escape'
import { mathLabel, nameLabel, abbreviate, textWidth } from '../../src/lib/tikz/text'
import { differencePolygons, lttb } from '../../src/lib/tikz/geometry'
import { plotModels } from '../../src/lib/tikz/model'
import { layoutFigure, findOverlaps, outside } from '../../src/lib/tikz/layout'
import { buildFigure } from '../../src/lib/tikz/figure'
import { TARGETS, TIKZ_DEFAULTS, fonts, resolveOptions, type TargetName } from '../../src/lib/tikz/options'
import { parseSettings, tikzFiles } from '../../src/lib/tikz/zip'
import { Names } from '../../src/lib/model/names'
import { COLORMAPS, luminance, sample } from '../../src/lib/tikz/colormaps'
import type { MarkKind, PlotSpec } from '../../src/lib/plot/spec'

describe('LaTeX labels', () => {
  it('escapes every special character', () => {
    expect(tex('a_b % c & d # e $ f { g } h ~ i ^ j \\ k')).toBe('a\\_b \\% c \\& d \\# e \\$ f \\{ g \\} h \\textasciitilde{} i \\textasciicircum{} j \\textbackslash{} k')
  })
  it('writes the viewer’s symbols and parameters in math mode', () => {
    expect(mathLabel('Activity a_k(t)')).toBe('Activity $a_k(t)$')
    expect(mathLabel('Observed |AUC|')).toBe('Observed $|\\mathrm{AUC}|$')
    expect(mathLabel('Share of Σ|β|')).toBe('Share of $\\Sigma|\\beta|$')
    expect(mathLabel('c_k and A_i')).toBe('$c_k$ and $A_i$')
    expect(mathLabel('α (stacked)')).toContain('$\\alpha')
  })
  it('never reads names from the data as math', () => {
    expect(nameLabel('SUB1 S_10')).toBe('SUB1 S\\_10')
    expect(nameLabel('c_k')).toBe('c\\_k')
    expect(nameLabel('AB…YZ')).toBe('AB\\ldots{}YZ')
  })
  it('writes full float64 precision and nan for null', () => {
    expect(num(0.1)).toBe('0.10000000000000001')
    expect(num(null)).toBe('nan')
  })
  it('abbreviates to unique names and lists the full ones', () => {
    const a = abbreviate(['PROTEINKINASE_ALPHA_1', 'PROTEINKINASE_BETAA_1'], 7, 14)
    expect(new Set(a.short).size).toBe(2)
    expect(a.short.every((s) => textWidth(s, 7) <= 16)).toBe(true)
    expect(a.key.map((k) => k[1])).toEqual(['PROTEINKINASE_ALPHA_1', 'PROTEINKINASE_BETAA_1'])
  })
})

describe('geometry helpers', () => {
  it('splits difference polygons at sign changes and at gaps', () => {
    expect(differencePolygons([0, 1, 2], [0, 0, 0], [1, -1, -1]).map((x) => x.sign)).toEqual([1, -1])
    expect(differencePolygons([0, 1, 2, 3], [0, 0, 0, 0], [1, 1, NaN, 1])).toHaveLength(1)
  })
  it('lttb keeps the endpoints and the requested count', () => {
    const xs = Array.from({ length: 1000 }, (_, i) => i)
    const k = lttb(xs, xs.map((x) => Math.sin(x / 30)), 100)
    expect([k.length, k[0], k[99]]).toEqual([100, 0, 999])
  })
})

describe('colour maps', () => {
  it('sequential maps are monotone in lightness (greyscale safe)', () => {
    for (const name of ['viridis', 'cividis', 'grey'] as const) {
      const l = Array.from({ length: 20 }, (_, i) => luminance(sample(name, i / 19)))
      const dir = Math.sign(l[19] - l[0])
      expect(l.every((v, i) => !i || Math.sign(v - l[i - 1]) !== -dir), name).toBe(true)
    }
  })
  it('a diverging map keeps the direction of the screen', () => {
    const bar = (top: string) => plotModels({ ...heat(['a'], ['b']), scales: { x: band(['a']), y: band(['b']), color: { type: 'diverging', domain: [-1, 1], fn: (v: number) => (v > 0 ? top : '#888888') } } } as PlotSpec)[0].colorbar!.reverse
    expect(bar('#2166ac')).toBe(true)
    expect(bar('#b2182b')).toBe(false)
  })
  it('the default diverging map has ends of different lightness', () => {
    const [a, b] = [COLORMAPS.blueorange[0], COLORMAPS.blueorange[COLORMAPS.blueorange.length - 1]]
    expect(Math.abs(luminance(a) - luminance(b))).toBeGreaterThan(60)
  })
})

function spec(marks: { kind: MarkKind; props: Record<string, any>; glyph?: string }[], scales: Record<string, any> = {}, options: Record<string, any> = {}): PlotSpec {
  return {
    id: 1,
    options: () => ({ grid: true, x: { label: 'Time (min)' }, y: { label: 'Fold change' }, ...options }),
    marks: marks.map((m) => ({ kind: m.kind, props: () => m.props, glyph: m.glyph })),
    scales: { x: { type: 'linear', domain: [0, 10] }, y: { type: 'linear', domain: [0, 2] }, ...scales },
    width: 460,
    height: 300,
  }
}

const D = [
  { t: 0, v: 1, g: 'a', lo: 0.8, hi: 1.2 },
  { t: 2, v: 1.5, g: 'a', lo: 1.2, hi: 1.7 },
  { t: 4, v: null, g: 'a', lo: 1.1, hi: 1.6 },
  { t: 6, v: 1.25, g: 'b', lo: 1.0, hi: 1.4 },
  { t: 8, v: 0.75, g: 'b', lo: 0.5, hi: 0.9 },
]
const band = (d: string[]) => ({ type: 'band', domain: d })
const names = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}_${i}`)
const heat = (xs: string[], ys: string[]) =>
  spec([{ kind: 'Cell', props: { data: ys.flatMap((y, j) => xs.map((x, i) => ({ x, y, v: Math.sin(i + j) }))), x: 'x', y: 'y', fill: 'v' } }, { kind: 'Text', props: { data: ys.flatMap((y) => xs.map((x) => ({ x, y }))), x: 'x', y: 'y', text: () => '0.50' } }], { x: band(xs), y: band(ys), color: { type: 'diverging', domain: [-1, 1] } }, { x: { label: 'Kinase' }, y: { label: '' }, color: { type: 'diverging', legend: true, label: 'activity' } })

const CASES: [string, PlotSpec[]][] = [
  ['line', [spec([{ kind: 'Line', props: { data: D, x: 't', y: 'v', z: 'g', stroke: 'g' } }], { color: { type: 'ordinal', domain: ['a', 'b'], fn: (v: string) => (v === 'a' ? '#0072B2' : '#E69F00') } }, { color: { legend: true } })]],
  ['area-rule-dot', [spec([{ kind: 'AreaY', props: { data: D, x: 't', y1: 'lo', y2: 'hi', fill: '#56B4E9', fillOpacity: 0.4 } }, { kind: 'RuleY', props: { y: 1, stroke: 'red', strokeDasharray: '4 3' } }, { kind: 'Dot', props: { data: D, x: 't', y: 'lo', fill: '#009E73', r: 3 } }])]],
  ['heatmap-long-names', [heat(names(40, 'KINASE_WITH_A_LONG_NAME'), names(30, 'SUBSTRATE_SITE_S'))]],
  ['heatmap-small', [heat(['early', 'late'], ['SUB1 S_10', 'SUB2 T_3'])]],
  ['bars', [spec([{ kind: 'BarX', props: { data: names(25, 'KIN%&#').map((k, i) => ({ k, v: (i - 12) * 12345.6 })), x: 'v', y: 'k', fill: '#87ceeb' } }, { kind: 'Text', props: { data: [{ k: 'KIN%&#_0', v: -148147.2 }], x: 'v', y: 'k', text: () => 'β = −1', textAnchor: 'start', dx: 6 } }], { x: { type: 'linear', domain: [-160000, 160000] }, y: band(names(25, 'KIN%&#')) }, { x: { label: 'ΔAUC' }, y: { label: '' } })]],
  ['scatter-labels', [spec([{ kind: 'Dot', props: { data: D, x: 't', y: 'lo', fill: '#000000' } }, { kind: 'Text', props: { data: D, x: 't', y: 'lo', text: () => 'A_LONG_PROTEIN_NAME', dy: -9 } }])]],
  ['two-panels', [spec([{ kind: 'Line', props: { data: D, x: 't', y: 'lo', stroke: '#0072B2' } }], {}, { title: 'Fit' }), spec([{ kind: 'Dot', props: { data: D, x: 't', y: 'hi', fill: '#D55E00' } }], {}, { title: 'Residual' })]],
  ['log-symlog', [spec([{ kind: 'Line', props: { data: D.map((d) => ({ x: d.t * 100, y: 10 ** -d.t })), x: 'x', y: 'y', stroke: '#000000' } }], { x: { type: 'symlog', domain: [0, 960] }, y: { type: 'log', domain: [1e-9, 1] } })]],
]

describe('layout: no overlapping labels at any target and base size', () => {
  for (const [name, specs] of CASES) {
    it(name, () => {
      const models = specs.flatMap(plotModels)
      for (const target of Object.keys(TARGETS) as TargetName[]) {
        for (const basePt of [8, 9, 10, 11] as const) {
          for (const title of [false, true]) {
            const l = layoutFigure(models, resolveOptions(undefined, { target, basePt, title }), {}, 'Kinase × time activity of every kinase')
            const where = `${name} ${target} ${basePt}pt`
            expect(findOverlaps(l).map(([a, b]) => `${a.kind} “${a.text}” / ${b.kind} “${b.text}”`), where).toEqual([])
            expect(outside(l).map((b) => `${b.kind} ${b.text}`), where).toEqual([])
            expect(Math.min(...l.labels.map((b) => b.pt)), where).toBeGreaterThanOrEqual(6)
            expect(l.fonts.title, where).toBeGreaterThan(l.fonts.tick)
          }
        }
      }
    })
  }
  it('keeps the font hierarchy when the user asks for small sizes', () => {
    expect(fonts({ ...TIKZ_DEFAULTS, titlePt: 4, labelPt: 4, tickPt: 4, legendPt: 4 })).toEqual({ title: 6, label: 6, tick: 6, legend: 6 })
  })
  it('chooses the orientation from the content, keeps a chosen A4 page, and can be overridden', () => {
    const wide = plotModels(heat(names(40, 'K'), names(5, 'S')))
    const tall = plotModels(heat(names(4, 'K'), names(40, 'S')))
    expect(layoutFigure(wide, resolveOptions(undefined)).orientation).toBe('landscape')
    expect(layoutFigure(tall, resolveOptions(undefined)).orientation).toBe('portrait')
    const page = layoutFigure(wide, resolveOptions(undefined, { target: 'a4portrait' }))
    expect(page.width).toBe(160)
    expect(page.notes.join(' ')).toMatch(/A4 landscape would give it more room/)
    expect(layoutFigure(wide, resolveOptions(undefined, { target: 'a4portrait', orientation: 'landscape' })).width).toBe(247)
  })
  it('states abbreviations and thinned categories', () => {
    const l = layoutFigure(plotModels(CASES[2][1][0]), resolveOptions(undefined, { target: 'single' }))
    expect(l.notes.join('\n')).toMatch(/… .*= (KINASE|SUBSTRATE)|(KINASE|SUBSTRATE).*…/)
    expect(l.notes.join('\n')).toMatch(/is labelled|Cell labels are omitted/)
  })
})

describe('PGFPlots output (golden snapshots)', () => {
  for (const [name, specs] of CASES.filter(([n]) => n !== 'heatmap-long-names')) {
    it(name, async () => {
      const r = buildFigure(specs.flatMap(plotModels), resolveOptions(undefined), undefined, name, name)
      const files = Object.entries(r.emitted.files).map(([k, v]) => `%%% ${k}\n${v}`).join('\n')
      await expect(`${r.emitted.picture}\n${files}`).toMatchFileSnapshot(`./__snapshots__/tikz/${name}.tex`)
    })
  }
})

describe('data and reproducibility', () => {
  const data = Array.from({ length: 400 }, (_, i) => ({ t: i * 0.1 + 1e-9 * i, v: Math.sin(i) / 3 }))
  const models = plotModels(spec([{ kind: 'Line', props: { data, x: 't', y: 'v', stroke: '#000000' } }], { x: { type: 'linear', domain: [0, 40] }, y: { type: 'linear', domain: [-1, 1] } }))
  it('large tables become data files that round-trip bit for bit', () => {
    const r = buildFigure(models, resolveOptions(undefined), undefined, 'big', 'big')
    const [file] = Object.values(r.emitted.files)
    const rows = (file as string).trim().split('\n').slice(1).map((l) => l.split(' ').map(Number))
    rows.forEach((row, i) => expect(Object.is(row[0], data[i].t) && Object.is(row[1], data[i].v)).toBe(true))
  })
  it('draws a very large heat map as an image of its cells, with vector axes', () => {
    const big = plotModels(heat(names(80, 'K'), names(60, 'S')))
    const r = buildFigure(big, resolveOptions(undefined), undefined, 'big', 'big')
    const [name, png] = Object.entries(r.emitted.files)[0]
    expect(name).toBe('data/big-cells-1.png')
    expect([...(png as Uint8Array).subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG')
    expect(r.emitted.picture).toContain('\\includegraphics')
    expect(r.notes.join(' ')).toMatch(/60 × 80 cells are drawn as an image/)
  })
  it('writes the gene symbol beside every id in the data table', () => {
    const files = tikzFiles(models, { id: 'p', title: 'T', caption: 'C', report: undefined }, resolveOptions(undefined, {}), undefined, { bundleIds: ['x'], commits: ['TFOpt 0'], panelId: 'p', viewerVersion: '0', exportDate: 'd' }, [{ tf: 'Z9ZZT1', alpha: 1 }], new Names(new Map([['Z9ZZT1', 'TFA']])))
    expect(files['data/p.csv']).toMatch(/^tf,tf_gene,alpha\r?\nZ9ZZT1,TFA,1/)
  })
  it('saves the settings in the .tex file so that an export can be reproduced', () => {
    const options = resolveOptions(undefined, { target: 'double', basePt: 10, legend: 'bottom' })
    const files = tikzFiles(models, { id: 'act-lines', title: 'T', caption: 'C α', report: undefined }, options, undefined, { bundleIds: ['tfopt-x'], commits: ['TFOpt 0'], panelId: 'act-lines', viewerVersion: '0', exportDate: 'd' })
    expect(parseSettings(files['act-lines.tex'] as string)).toEqual(options)
    expect(files['act-lines-standalone.tex']).toContain('\\documentclass[border=1mm]{standalone}')
    expect(JSON.parse(files['model.json'] as string)).toHaveLength(1)
    expect(files['layout.json']).toContain('"labels"')
  })
})
