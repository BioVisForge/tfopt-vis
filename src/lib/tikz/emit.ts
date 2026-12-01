/**
 * Plot models + layout → one tikzpicture. Axis boxes, labels, legend and colour bar are placed in mm
 * from the layout, and the bounding box is the computed figure, so the paper shows exactly that layout.
 */
import type { AxisModel, Layer, PlotModel } from './model'
import { fraction, markRadius, GAP, PAD, SWATCH, TICK, xPad, type FigureLayout, type PanelLayout } from './layout'
import { barColor, luminance, sample } from './colormaps'
import { mathLabel, nameLabel, lineHeight } from './text'
import { num, short } from './escape'
import { lttb } from './geometry'
import { cellPng } from './raster'
import { MIN_PT } from './options'
import { okabeItoNames } from '../ui/palette'

/** Tables up to this many rows are written into the .tex file; larger ones become data/*.dat. */
export const INLINE_ROWS = 150
/** Points per figure that TeX draws comfortably with pdfLaTeX's fixed memory (measured: 5,000). */
export const MAX_POINTS = 4000
/** Heat maps with more cells than this become an image of the cells (TeX memory); axes and text stay vector. */
export const MAX_CELLS = 3000

export interface Emitted {
  picture: string
  files: Record<string, string | Uint8Array>
  notes: string[]
  points: number
}

const mm = (v: number) => `${Number(v.toFixed(3))}mm`
const at = (x: number, y: number) => `(${mm(x)},${mm(-y)})`
const font = (pt: number) => `\\fontsize{${pt}}{${(pt * 1.2).toFixed(1)}}\\selectfont`
const PATTERNS = ['', 'north east lines', 'north west lines', 'horizontal lines', 'vertical lines', 'dots', 'grid', 'crosshatch dots']

class Writer {
  colors = new Map<string, string>()
  files: Record<string, string | Uint8Array> = {}
  notes: string[] = []
  points = 0
  private seq = 0
  image(png: Uint8Array): string {
    const file = `data/${this.name}-cells-${++this.seq}.png`
    this.files[file] = png
    return `\\tovdatadir/${file}`
  }
  constructor(readonly name: string, readonly budget: number) {}
  color(hex: string): string {
    const key = hex.toUpperCase()
    let n = this.colors.get(key)
    if (!n) {
      n = okabeItoNames[key] ?? `tov${key.slice(1)}`
      this.colors.set(key, n)
    }
    return n
  }
  /** A pgfplots table argument: inline when small, else a data file. */
  table(header: string[], rows: number[][]): string {
    this.points += rows.length
    const body = header.join(' ') + '\n' + rows.map((r) => r.map(num).join(' ')).join('\n') + '\n'
    if (rows.length <= INLINE_ROWS) return `{\n${body}}`
    const file = `data/${this.name}-${++this.seq}.dat`
    this.files[file] = body
    return `{\\tovdatadir/${file}}`
  }
}

const dashStyle = (d: string | undefined) => {
  if (!d) return ''
  if (/^[a-z]/.test(d)) return d === 'solid' ? '' : d
  const p = d.trim().split(/[\s,]+/).map(Number)
  const seg: string[] = []
  for (let i = 0; i < p.length; i += 2) seg.push(`on ${(p[i] * 0.5).toFixed(2)}pt off ${((p[i + 1] ?? p[i]) * 0.5).toFixed(2)}pt`)
  return `dash pattern=${seg.join(' ')}`
}
const lw = (px: number) => `line width=${(px * 0.4).toFixed(2)}pt`
const opacity = (o: number, key = 'opacity') => (o < 1 ? `, ${key}=${o}` : '')
const join = (xs: (string | false | undefined)[]) => xs.filter(Boolean).join(', ')
const cs = (x: number, y: number) => `(axis cs:${short(x)},${short(y)})`

/** One mark per print-resolution cell: coincident points are drawn once. */
function distinct(pts: number[][], panel: PanelLayout, m: PlotModel, perMm: number): number[][] {
  const seen = new Set<string>()
  return pts.filter((p) => {
    const k = `${Math.round(fraction(m.x, panel.x.domain, p[0]) * panel.box.w * perMm)}:${Math.round(fraction(m.y, panel.y.domain, p[1]) * panel.box.h * perMm)}`
    return seen.has(k) ? false : (seen.add(k), true)
  })
}

function layerTex(l: Layer, m: PlotModel, p: PanelLayout, layout: FigureLayout, w: Writer, total: number): string[] {
  const legend = (key: string | undefined) => (key === undefined ? undefined : layout.legend.items.find((e) => e.key === key))
  /** greyscale: legend entries get their own colour map level */
  const colorOf = (hex: string, key?: string) => {
    const e = legend(key)
    if (layout.colormap === 'grey' && e) return sample('grey', 0.3 + (0.7 * e.index) / Math.max(1, layout.legend.items.length - 1))
    return hex
  }
  switch (l.type) {
    case 'line': {
      let pts = l.pts
      if (total > w.budget && pts.length > 50) {
        const keep = lttb(pts.map((q) => q[0]), pts.map((q) => q[1]), Math.max(50, Math.floor((pts.length * w.budget) / total)))
        w.notes.push(`Lines are downsampled for TeX (largest-triangle-three-buckets, ${pts.length} → ${keep.length} points).`)
        pts = keep.map((i) => pts[i])
      }
      const e = legend(l.key)
      const dash = l.dash ?? (e && layout.legend.items.length > 1 ? e.dash : undefined)
      const step = l.step === 'step-after' ? 'const plot mark left' : l.step === 'step-before' ? 'const plot mark right' : l.step ? 'const plot mark mid' : ''
      return [`\\addplot[${join(['no markers', `color=${w.color(colorOf(l.color, l.key))}`, lw(l.width), dashStyle(dash), step, l.opacity < 1 && `draw opacity=${l.opacity}`])}] table ${w.table(['x', 'y'], pts)};`]
    }
    case 'segments': {
      let rows = l.rows
      if (total > w.budget) {
        // thin each polyline (NaN rows separate them); lines beyond the budget keep their end points
        const runs: number[][][] = [[]]
        for (const r of l.rows) {
          if (r.every(Number.isFinite)) runs[runs.length - 1].push(r)
          else if (runs[runs.length - 1].length) runs.push([])
        }
        const filled = runs.filter((r) => r.length)
        const per = Math.max(2, Math.floor(w.budget / Math.max(1, filled.length)))
        const step = Math.max(1, Math.ceil((filled.length * 2) / w.budget))
        const kept = filled.filter((_, i) => i % step === 0)
        rows = kept.flatMap((r) => [...(per < 3 ? [r[0], r[r.length - 1]] : lttb(r.map((q) => q[0]), r.map((q) => q[1]), per).map((i) => r[i])), [NaN, NaN]])
        if (rows.length < l.rows.length) w.notes.push(`Lines are thinned for TeX (${filled.length} lines, ${kept.length} drawn); all values are in the data files.`)
      }
      return [`\\addplot[${join(['no markers', `color=${w.color(l.color)}`, lw(l.width), dashStyle(l.dash), l.opacity < 1 && `draw opacity=${l.opacity}`])}] table ${w.table(['x', 'y'], rows)};`]
    }
    case 'marks': {
      let pts = l.pts.filter((q) => q.every(Number.isFinite))
      if (total > w.budget) {
        const before = pts.length
        for (let perMm = 3; pts.length > w.budget && perMm > 0.2; perMm *= 0.75) pts = distinct(pts, p, m, perMm)
        if (pts.length < before) w.notes.push(`Points that overlap in print are drawn once (${before} → ${pts.length}); all points are in the data files.`)
      }
      if (!pts.length) return []
      const e = legend(l.key)
      const mark = e && l.mark === '*' && layout.legend.items.length > 1 ? e.mark : l.mark
      const col = w.color(colorOf(l.color, l.key))
      const size = markRadius(l.size)
      const filled = mark.endsWith('*')
      const edge = l.edge ? w.color(l.edge) : col
      return [`\\addplot[${join(['only marks', `mark=${mark}`, `mark size=${mm(size)}`, `mark options={solid, ${filled ? `fill=${col}, draw=${edge}` : `draw=${col}`}, line width=0.4pt${opacity(l.opacity)}}`])}] table ${w.table(['x', 'y'], pts)};`]
    }
    case 'area':
      return [`\\addplot[fill=${w.color(l.color)}, draw=none${opacity(l.opacity, 'fill opacity')}] table ${w.table(['x', 'y'], l.pts)} -- cycle;`]
    case 'bars':
    case 'rects': {
      const e = legend(l.key)
      const rects: [number, number, number, number][] = l.type === 'rects' ? l.rects : l.pts.filter((q) => q.every(Number.isFinite)).map(([x, y]) => [0, y - l.barWidth / 2, x, y + l.barWidth / 2])
      const col = w.color(colorOf(l.color, l.key))
      const pattern = e && layout.legend.items.length > 1 ? PATTERNS[e.index % PATTERNS.length] : ''
      w.points += rects.length
      return rects.flatMap(([x1, y1, x2, y2]) => {
        // a log axis cannot start at 0: bars start at the axis minimum
        const a = m.x.kind === 'log' ? Math.max(x1, p.x.domain[0]) : x1
        const path = `${cs(a, y1)} rectangle ${cs(x2, y2)}`
        return [`\\fill[${col}] ${path};`, ...(pattern ? [`\\fill[pattern=${pattern}, pattern color=black!35] ${path};`] : [])]
      })
    }
    case 'box': {
      const s = l.stats
      const x = l.position
      w.points += s.outliers.length + 5
      return [
        `\\draw ${cs(x, s.whiskerLow)} -- ${cs(x, s.q1)} ${cs(x, s.q3)} -- ${cs(x, s.whiskerHigh)};`,
        `\\filldraw[fill=${w.color(l.color)}] ${cs(x - 0.3, s.q1)} rectangle ${cs(x + 0.3, s.q3)};`,
        `\\draw[line width=1pt] ${cs(x - 0.3, s.median)} -- ${cs(x + 0.3, s.median)};`,
        ...s.outliers.map((o) => `\\fill ${cs(x, o)} circle[radius=0.4mm];`),
      ]
    }
    case 'cells': {
      const bar = m.colorbar
      const hexOf = (c: (typeof l.cells)[number]) => {
        if (c.key !== undefined) return colorOf(m.legend.find((e) => e.key === c.key)?.color ?? '#999999', c.key)
        return Number.isFinite(c.value) && bar ? barColor(layout.colormap, bar, c.value) : null
      }
      const nx = m.x.categories?.length ?? 0
      const ny = m.y.categories?.length ?? 0
      if (l.cells.length > MAX_CELLS && nx && ny) {
        const at = new Map(l.cells.map((c) => [c.y * nx + c.x, hexOf(c)]))
        const file = w.image(cellPng(nx, ny, (x, y) => at.get(y * nx + x) ?? null))
        w.notes.push(`The ${ny} × ${nx} cells are drawn as an image (too many for TeX); axes and labels are vector, values are in the data files.`)
        return [`\\node[anchor=north west, inner sep=0pt] at (rel axis cs:0,1) {\\includegraphics[width=${mm(p.box.w)}, height=${mm(p.box.h)}, interpolate=false]{${file}}};`]
      }
      w.points += l.cells.length
      return l.cells.flatMap((c) => {
        const hex = hexOf(c)
        if (!hex) return []
        const e = legend(c.key)
        const path = `${cs(c.x - 0.47, c.y - 0.47)} rectangle ${cs(c.x + 0.47, c.y + 0.47)}`
        // categorical heat maps without cell labels get a pattern, so greyscale prints stay readable
        const pattern = e && !layout.cellLabels && layout.legend.items.length > 1 ? PATTERNS[e.index % PATTERNS.length] : ''
        return [`\\fill[${w.color(hex)}] ${path};`, ...(pattern ? [`\\fill[pattern=${pattern}, pattern color=black!35] ${path};`] : [])]
      })
    }
    case 'arrows':
      return l.arrows.map(([x, y, x1, y1]) => `\\draw[->, ${w.color(l.color)}] ${cs(x, y)} -- ${cs(x1, y1)};`)
    case 'text':
      return [] // placed by the layout
  }
}

/** Fill colour under an annotation of a heat map, to choose black or white ink. */
function under(m: PlotModel, layout: FigureLayout, x: number, y: number): string | null {
  for (const l of m.layers) {
    if (l.type !== 'cells') continue
    const c = l.cells.find((c) => c.x === x && c.y === y)
    if (!c) continue
    if (c.key !== undefined) return m.legend.find((e) => e.key === c.key)?.color ?? null
    const bar = m.colorbar
    return bar && Number.isFinite(c.value) ? barColor(layout.colormap, bar, c.value) : null
  }
  return null
}

function axisOptions(k: 'x' | 'y', a: AxisModel, p: PanelLayout, grid: boolean): string[] {
  const l = p[k]
  const o = [`${k}min=${short(l.domain[0])}`, `${k}max=${short(l.domain[1])}`]
  if (a.reverse) o.push(`${k} dir=reverse`)
  if (a.kind === 'log') o.push(`${k}mode=log`, `log ticks with fixed point/.code={}`)
  if (a.kind === 'symlog') {
    const fpu = (expr: string) => `{\\begingroup\\pgfkeys{/pgf/fpu=true,/pgf/fpu/output format=fixed}\\pgfmathparse{${expr}}\\pgfmathsmuggle\\pgfmathresult\\endgroup}`
    o.push(`${k} coord trafo/.code=${fpu(`sign(#1)*ln(1+abs(#1)/${a.constant})`)}`, `${k} coord inv trafo/.code=${fpu(`sign(#1)*${a.constant}*(exp(abs(#1))-1)`)}`)
  }
  if (!l.ticks.length) o.push(`${k}tick=\\empty`)
  else {
    const label = (t: (typeof l.ticks)[number]) => (a.categories ? t.lines.map(nameLabel).join('\\\\') : t.math ? t.text : mathLabel(t.text).replace(/^-/, '$-$'))
    o.push(`${k}tick={${l.ticks.map((t) => short(t.value)).join(',')}}`, `${k}ticklabels={${l.ticks.map((t) => `{${label(t)}}`).join(',')}}`)
  }
  if (a.categories) o.push(`${k} tick style={draw=none}`)
  else if (a.kind === 'linear') o.push(`scaled ${k} ticks=false`)
  if (grid && !a.categories) o.push(`${k}majorgrids`)
  return o
}

function axisBody(m: PlotModel, p: PanelLayout, layout: FigureLayout, w: Writer, total: number): string[] {
  const out = m.layers.flatMap((l) => layerTex(l, m, p, layout, w, total))
  for (const t of p.texts) {
    const bg = under(m, layout, t.x, t.y)
    const color = bg ? (luminance(bg) > 140 ? 'black' : 'white') : t.color ? w.color(t.color) : 'black'
    out.push(`\\node[anchor=${t.anchor}, inner sep=0pt, xshift=${mm(t.dx)}, yshift=${mm(t.dy)}, text=${color}, font=${font(t.pt)}] at ${cs(t.x, t.y)} {${nameLabel(t.text)}};`)
  }
  return out
}

function options(m: PlotModel, p: PanelLayout, layout: FigureLayout): string[] {
  const f = layout.fonts
  const o = ['scale only axis', `width=${mm(p.box.w)}`, `height=${mm(p.box.h)}`]
  if (m.x.kind === 'hidden') o.push('hide axis', `xmin=${short(p.x.domain[0])}`, `xmax=${short(p.x.domain[1])}`, `ymin=${short(p.y.domain[0])}`, `ymax=${short(p.y.domain[1])}`, ...(m.y.reverse ? ['y dir=reverse'] : []))
  else o.push(...axisOptions('x', m.x, p, m.grid.x), ...axisOptions('y', m.y, p, m.grid.y))
  const rot = p.x.rotate === 45 ? 'rotate=45, anchor=north east' : p.x.rotate === 90 ? 'rotate=90, anchor=east' : 'anchor=north'
  o.push(`xticklabel style={${rot}, align=center, inner sep=0mm, yshift=${mm(-xPad(f.tick))}, font=${font(f.tick)}}`, `yticklabel style={anchor=east, inner sep=${mm(PAD)}, font=${font(f.tick)}}`)
  return o
}

export interface EmitOptions {
  name: string
  budget?: number
}

export function emitFigure(models: PlotModel[], layout: FigureLayout, opt: EmitOptions): Emitted {
  const w = new Writer(opt.name, opt.budget ?? MAX_POINTS)
  const f = layout.fonts
  const total = models.reduce((s, m) => s + m.layers.reduce((n, l) => n + ('pts' in l ? l.pts.length : 'rows' in l ? l.rows.length : 0), 0), 0)
  const body: string[] = []
  const common = ['tick align=outside', 'tick pos=left', `major tick length=${mm(TICK)}`, 'unbounded coords=jump', 'axis line style={draw=black!60}', 'tick style={draw=black!60}', 'grid style={draw=black!12}', 'clip mode=individual', 'axis on top=false']
  if (models.length > 1) {
    const p0 = layout.panels[0].box
    // a group is positioned by shifting its first axis: `at` does not apply to groupplot
    body.push(`\\begin{scope}[shift={${at(p0.x, p0.y)}}]`, `\\begin{groupplot}[group style={group size=${layout.columns} by ${layout.rows}, horizontal sep=${mm(layout.hsep)}, vertical sep=${mm(layout.vsep)}}, ${common.join(', ')}, scale only axis, width=${mm(p0.w)}, height=${mm(p0.h)}, anchor=north west]`)
    models.forEach((m, i) => body.push(`\\nextgroupplot[${options(m, layout.panels[i], layout).join(', ')}]`, ...axisBody(m, layout.panels[i], layout, w, total)))
    body.push('\\end{groupplot}', '\\end{scope}')
  } else {
    const p = layout.panels[0]
    body.push(`\\begin{axis}[${[...common, ...options(models[0], p, layout)].join(', ')}, at={${at(p.box.x, p.box.y)}}, anchor=north west]`, ...axisBody(models[0], p, layout, w, total), '\\end{axis}')
  }

  // axis labels and titles, at the positions the layout checked
  const node = (x: number, y: number, text: string, pt: number, extra = '') => `\\node[anchor=north, inner sep=0pt, font=${font(pt)}${extra}] at ${at(x, y)} {${text}};`
  layout.panels.forEach((p) => {
    p.x.labelLines.forEach((line, k) => body.push(node(p.box.x + p.box.w / 2, p.box.y + p.box.h + p.x.labelOffset + k * lineHeight(f.label), mathLabel(line), f.label)))
    p.y.labelLines.forEach((line, k) => {
      const x = p.box.x - p.y.labelOffset - (p.y.labelLines.length - k - 0.5) * lineHeight(f.label)
      body.push(`\\node[rotate=90, anchor=center, inner sep=0pt, font=${font(f.label)}] at ${at(x, p.box.y + p.box.h / 2)} {${mathLabel(line)}};`)
    })
    p.titleLines.forEach((line, k) => body.push(node(p.box.x + p.box.w / 2, p.box.y - GAP / 2 - lineHeight(f.tick) / 2 - (p.titleLines.length - k) * lineHeight(f.label), mathLabel(line), f.label)))
  })
  layout.title?.lines.forEach((line, k) => body.push(node(layout.title!.x, k * lineHeight(f.title), mathLabel(line), f.title, ', text depth=0.2ex')))

  for (const e of layout.legend.items) {
    const col = w.color(layout.colormap === 'grey' ? sample('grey', 0.3 + (0.7 * e.index) / Math.max(1, layout.legend.items.length - 1)) : e.color)
    const many = layout.legend.items.length > 1
    if (e.shape === 'line') body.push(`\\draw[${join([col, 'line width=0.8pt', many ? dashStyle(e.dash) : ''])}] ${at(e.x, e.y)} -- ${at(e.x + SWATCH, e.y)};`)
    else if (e.shape === 'mark') body.push(`\\draw plot[mark=${many ? e.mark : '*'}, mark size=0.8mm, mark options={fill=${col}, draw=${col}}] coordinates {${at(e.x + SWATCH / 2, e.y)}};`)
    else {
      const r = `${at(e.x + 1, e.y - 1.2)} rectangle ${at(e.x + 1 + 3, e.y + 1.2)}`
      const pattern = many && !layout.cellLabels ? PATTERNS[e.index % PATTERNS.length] : ''
      body.push(`\\filldraw[fill=${col}, draw=black!50, line width=0.2pt] ${r};`)
      if (pattern) body.push(`\\fill[pattern=${pattern}, pattern color=black!35] ${r};`)
    }
    body.push(`\\node[anchor=west, inner sep=0pt, font=${font(f.legend)}] at ${at(e.x + SWATCH + 1, e.y)} {${nameLabel(e.short)}};`)
  }

  const bar = layout.colorbar
  if (bar) {
    const n = 48
    for (let i = 0; i < n; i++) {
      const col = w.color(barColor(bar.colormap, { min: 0, max: 1, reverse: bar.reverse }, (i + 0.5) / n))
      const { x, y, w: bw, h } = bar.box
      body.push(bar.vertical ? `\\fill[${col}] ${at(x, y + h - ((i + 1) * h) / n)} rectangle ${at(x + bw, y + h - (i * h) / n + 0.05)};` : `\\fill[${col}] ${at(x + (i * bw) / n, y)} rectangle ${at(x + ((i + 1) * bw) / n + 0.05, y + h)};`)
    }
    body.push(`\\draw[black!60, line width=0.3pt] ${at(bar.box.x, bar.box.y)} rectangle ${at(bar.box.x + bar.box.w, bar.box.y + bar.box.h)};`)
    for (const t of bar.ticks) {
      const p = (t.value - bar.min) / (bar.max - bar.min || 1)
      const text = t.text.replace(/^-/, '$-$')
      if (bar.vertical) {
        const y = bar.box.y + bar.box.h * (1 - p)
        body.push(`\\draw[black!60] ${at(bar.box.x + bar.box.w, y)} -- ${at(bar.box.x + bar.box.w + TICK, y)};`, `\\node[anchor=west, inner sep=0pt, font=${font(f.tick)}] at ${at(bar.box.x + bar.box.w + TICK + PAD, y)} {${text}};`)
      } else {
        const x = bar.box.x + bar.box.w * p
        body.push(`\\draw[black!60] ${at(x, bar.box.y + bar.box.h)} -- ${at(x, bar.box.y + bar.box.h + TICK)};`, node(x, bar.box.y + bar.box.h + TICK + PAD, text, f.tick))
      }
    }
    const tw = Math.max(0, ...layout.labels.filter((l) => l.kind === 'colorbar' && l.pt === f.tick).map((l) => l.poly[1][0] - l.poly[0][0]))
    bar.labelLines.forEach((line, k) => {
      const lh = lineHeight(f.label)
      if (bar.vertical) body.push(`\\node[rotate=90, anchor=center, inner sep=0pt, font=${font(f.label)}] at ${at(bar.box.x + bar.box.w + TICK + PAD + tw + GAP + (k + 0.5) * lh, bar.box.y + bar.box.h / 2)} {${mathLabel(line)}};`)
      else body.push(node(bar.box.x + bar.box.w / 2, bar.box.y + bar.box.h + TICK + PAD + lineHeight(f.tick) + GAP / 2 + k * lh, mathLabel(line), f.label))
    })
  }

  const colors = [...w.colors.entries()].map(([hex, n]) => `\\definecolor{${n}}{HTML}{${hex.slice(1)}}`)
  const picture = [
    '\\providecommand{\\tovdatadir}{.}% set this to the folder of this file when you \\input it from elsewhere',
    '\\begin{tikzpicture}',
    ...colors,
    `\\useasboundingbox ${at(0, 0)} rectangle ${at(layout.width, layout.height)};`,
    ...body,
    '\\end{tikzpicture}%',
    '',
  ].join('\n')
  return { picture, files: w.files, notes: [...new Set(w.notes)], points: w.points }
}

/** Preamble lines the picture needs. Math sub- and superscripts never go below 6 pt. */
export function preamble(layout: FigureLayout): string {
  const f = layout.fonts
  const sizes = [...new Set([f.title, f.label, f.tick, f.legend, Math.max(MIN_PT, f.tick - 1)])].sort((a, b) => a - b)
  return [
    '\\usepackage{graphicx}',
    '\\usepackage{pgfplots}',
    '\\pgfplotsset{compat=1.18}',
    '\\usepgfplotslibrary{groupplots}',
    '\\usetikzlibrary{patterns}',
    ...sizes.map((s) => `\\DeclareMathSizes{${s}}{${s}}{${Math.max(MIN_PT, s * 0.75)}}{${Math.max(MIN_PT, s * 0.6)}}`),
  ].join('\n')
}


