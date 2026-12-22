/**
 * Layout of one exported figure: a pure function of the plot models, the options and the panel preset.
 * Coordinates are mm from the top left of the figure, y downwards. Every label gets a polygon, so that
 * overlaps can be checked (`findOverlaps`) without compiling.
 */
import type { AxisModel, PlotModel } from './model'
import { fonts, TARGETS, MIN_PT, type Fonts, type TikzOptions, type TikzPreset } from './options'
import { abbreviate, lineHeight, textWidth, wrap } from './text'
import { DASHES, MARKS, type ColormapName } from './colormaps'

export type Pt = [number, number]
export type LabelKind = 'title' | 'axis' | 'tick' | 'legend' | 'cell' | 'annotation' | 'colorbar'

export interface Label {
  kind: LabelKind
  text: string
  pt: number
  poly: Pt[]
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Tick {
  value: number
  text: string
  /** wrapped lines (category labels) */
  lines: string[]
  /** numeric labels are already LaTeX (powers of ten) */
  math: boolean
}

export interface AxisLayout {
  /** data range after padding for annotations */
  domain: [number, number]
  ticks: Tick[]
  rotate: 0 | 45 | 90
  /** common factor 10^exponent taken out of the tick labels */
  exponent: number
  labelLines: string[]
  /** distance (mm) from the axis box to the near side of the axis label */
  labelOffset: number
}

export interface TextItem {
  x: number
  y: number
  text: string
  pt: number
  color?: string
  anchor: 'center' | 'west' | 'east'
  /** offset from the data point in mm, y up */
  dx: number
  dy: number
}

export interface PanelLayout {
  box: Rect
  x: AxisLayout
  y: AxisLayout
  titleLines: string[]
  texts: TextItem[]
}

export interface LegendItem {
  key: string
  short: string
  color: string
  shape: 'line' | 'mark' | 'fill'
  mark: string
  dash: string
  index: number
  x: number
  y: number
}

export interface ColorbarLayout {
  box: Rect
  vertical: boolean
  min: number
  max: number
  ticks: { value: number; text: string }[]
  labelLines: string[]
  colormap: ColormapName
  reverse: boolean
}

export interface FigureLayout {
  width: number
  height: number
  maxHeight: number
  orientation: 'portrait' | 'landscape'
  fonts: Fonts
  columns: number
  rows: number
  hsep: number
  vsep: number
  panels: PanelLayout[]
  title: { lines: string[]; x: number; y: number } | null
  legend: { items: LegendItem[]; position: 'inside' | 'top' | 'bottom' | 'right' | 'none'; box: Rect | null }
  colorbar: ColorbarLayout | null
  colormap: ColormapName
  cellLabels: boolean
  labels: Label[]
  /** notes for the caption and the .tex header */
  notes: string[]
}

/** tick length, tick label padding, gap between elements (mm) */
export const TICK = 1
export const PAD = 0.5
export const GAP = 1.2
export const SWATCH = 5
/** gap below the ticks to the x tick labels: clears the lowest y tick label at the axis corner */
export const xPad = (tickPt: number) => Math.max(PAD, lineHeight(tickPt) / 2 - TICK + 0.2)
const MIN_AXIS = 14

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

/** Separating-axis test of two convex polygons; touching within `tol` mm does not count. */
export function overlaps(a: Pt[], b: Pt[], tol = 0.05): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i]
      const [x2, y2] = poly[(i + 1) % poly.length]
      const len = Math.hypot(x2 - x1, y2 - y1) || 1
      const n: Pt = [(y1 - y2) / len, (x2 - x1) / len]
      const proj = (p: Pt[]) => p.map((q) => q[0] * n[0] + q[1] * n[1])
      const pa = proj(a)
      const pb = proj(b)
      if (Math.max(...pa) <= Math.min(...pb) + tol || Math.max(...pb) <= Math.min(...pa) + tol) return false
    }
  }
  return true
}

export function findOverlaps(l: FigureLayout): [Label, Label][] {
  const out: [Label, Label][] = []
  for (let i = 0; i < l.labels.length; i++) for (let j = i + 1; j < l.labels.length; j++) if (overlaps(l.labels[i].poly, l.labels[j].poly)) out.push([l.labels[i], l.labels[j]])
  // tick and axis labels never run into a plot area
  for (const a of l.labels) {
    if (a.kind !== 'tick' && a.kind !== 'axis') continue
    for (const p of l.panels) if (overlaps(a.poly, rect(p.box.x, p.box.y, p.box.w, p.box.h))) out.push([a, { kind: 'axis', text: '(plot area)', pt: a.pt, poly: [] }])
  }
  return out
}

/** Labels reaching outside the figure. */
export function outside(l: FigureLayout, tol = 0.3): Label[] {
  return l.labels.filter((b) => b.poly.some(([x, y]) => x < -tol || y < -tol || x > l.width + tol || y > l.height + tol))
}

export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count)
  const p = 10 ** Math.floor(Math.log10(raw))
  const f = raw / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p
}

function linearTicks([lo, hi]: [number, number], count: number): number[] {
  if (!(hi > lo)) return [lo]
  const step = niceStep(hi - lo, count)
  const out: number[] = []
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)))
  return out
}

/** Position of a value on an axis, 0..1 (before reversal). */
export function fraction(a: AxisModel, domain: [number, number], v: number): number {
  const tr = (x: number) => (a.kind === 'log' ? Math.log10(x) : a.kind === 'symlog' ? Math.sign(x) * Math.log1p(Math.abs(x) / a.constant) : x)
  const lo = tr(domain[0])
  const hi = tr(domain[1])
  return hi === lo ? 0.5 : (tr(v) - lo) / (hi - lo)
}

function numberText(v: number, step: number): string {
  const decimals = step > 0 ? Math.min(10, Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (Math.abs(step / 10 ** Math.floor(Math.log10(step)) - 2.5) < 1e-6 ? 1 : 0))) : 2
  const s = v.toFixed(decimals)
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s
}

/** Common power of ten for very large or very small axes. */
function exponentOf(domain: [number, number]): number {
  const m = Math.max(Math.abs(domain[0]), Math.abs(domain[1]))
  if (!(m > 0)) return 0
  const e = Math.floor(Math.log10(m))
  return e >= 4 || e <= -3 ? e : 0
}

const tickWidth = (t: Tick, pt: number) => (t.math ? textWidth(t.text.replace(/\$|\\times|[{}^]/g, ''), pt) : Math.max(...t.lines.map((l) => textWidth(l, pt))))
const tickHeight = (t: Tick, pt: number) => (t.math ? lineHeight(pt) * 1.25 : t.lines.length * lineHeight(pt))

/** Numeric ticks for an axis of `length` mm, reduced until the labels do not touch. */
function numericTicks(a: AxisModel, domain: [number, number], length: number, horizontal: boolean, pt: number, maxCount: number | null): { ticks: Tick[]; exponent: number } {
  const plain = (value: number, text: string, math = false): Tick => ({ value, text, lines: [text], math })
  const exponent = a.kind === 'linear' && !a.tickText ? exponentOf(domain) : 0
  const f = 10 ** exponent
  const size = (t: Tick) => (horizontal ? tickWidth(t, pt) : tickHeight(t, pt))
  const fits = (ts: Tick[]) => {
    const at = ts.map((t) => ({ p: fraction(a, domain, t.value) * length, s: size(t) })).sort((x, y) => x.p - y.p)
    return at.every((x, i) => !i || x.p - at[i - 1].p >= (x.s + at[i - 1].s) / 2 + 0.8)
  }
  /** keep ticks greedily from the low end, dropping those that would touch */
  const thin = (ts: Tick[]) => ts.reduce<Tick[]>((acc, t) => (fits([...acc, t]) ? [...acc, t] : acc), [])
  const cap = (ts: Tick[]) => (maxCount && ts.length > maxCount ? ts.filter((_, i) => i % Math.ceil(ts.length / maxCount) === 0) : ts)
  if (a.ticks) return { ticks: thin(cap(a.ticks.map((v, i) => plain(v, a.tickText?.[i] ?? String(v))))), exponent: 0 }
  if (a.kind === 'log') {
    const lo = Math.floor(Math.log10(domain[0]))
    const hi = Math.ceil(Math.log10(domain[1]))
    const inside = (v: number) => v >= domain[0] * (1 - 1e-9) && v <= domain[1] * (1 + 1e-9)
    let ts: Tick[] = []
    for (let e = lo; e <= hi; e++) if (inside(10 ** e)) ts.push(plain(10 ** e, `$10^{${e}}$`, true))
    if (ts.length < 2) {
      ts = []
      for (let e = lo; e <= hi; e++) for (const m of [1, 2, 5]) if (inside(m * 10 ** e)) ts.push(plain(m * 10 ** e, `$${m}\\times 10^{${e}}$`, true))
    }
    const k = Math.max(1, Math.ceil(ts.length / (maxCount ?? Math.max(2, Math.floor(length / 10)))))
    return { ticks: thin(ts.filter((_, i) => i % k === 0)), exponent: 0 }
  }
  if (a.kind === 'symlog') {
    const vals = [0]
    for (let e = 0; e <= 12; e++) vals.push(10 ** e, -(10 ** e))
    const text = (v: number) => (Math.abs(v) >= 1000 ? `${v / 1000}k` : String(v))
    return { ticks: thin(cap(vals.filter((v) => v >= domain[0] && v <= domain[1]).sort((x, y) => Math.abs(x) - Math.abs(y)).map((v) => plain(v, text(v))))).sort((x, y) => x.value - y.value), exponent: 0 }
  }
  let count = Math.max(2, Math.min(maxCount ?? 6, Math.floor(length / (horizontal ? 9 : 6))))
  for (;;) {
    // whole-number data (ranks, counts): step 1, 2, 5 … and never a fraction
    let values = linearTicks(domain, count)
    if (a.integer && values.some((v) => !Number.isInteger(v))) {
      const whole = Math.max(1, Math.ceil((domain[1] - domain[0]) / (count + 1)))
      values = []
      for (let v = Math.ceil(domain[0] / whole) * whole; v <= domain[1]; v += whole) values.push(v)
    }
    const step = values.length > 1 ? values[1] - values[0] : Math.abs(values[0]) || 1
    const ts = values.map((v) => plain(v, numberText(v / f, step / f)))
    if (fits(ts) || count <= 1) return { ticks: fits(ts) ? ts : thin(ts), exponent }
    count--
  }
}

/** The ▶ that marks the selected row on screen is not part of the name. */
const cleanName = (s: string) => s.replace(/^▶\s*/, '')

interface CategoryAxis {
  ticks: Tick[]
  rotate: 0 | 45 | 90
}

/** Category labels along x: horizontal, wrapped, rotated, then every k-th (with a note). */
function xCategories(raw: string[], spacing: number, pt: number, force: number | null, notes: string[]): CategoryAxis {
  const names = raw.map(cleanName)
  const lh = lineHeight(pt)
  const tick = (value: number, text: string, lines = [text]): Tick => ({ value, text, lines, math: false })
  const widest = Math.max(0, ...names.map((n) => textWidth(n, pt)))
  if (force === null || force === 0) {
    if (widest + 0.8 <= spacing) return { ticks: names.map((n, i) => tick(i, n)), rotate: 0 }
    const wrapped = names.map((n) => wrap(n, pt, spacing - 0.8))
    if (wrapped.every((w) => w.length <= 2 && w.every((l) => textWidth(l, pt) + 0.8 <= spacing))) return { ticks: names.map((n, i) => tick(i, n, wrapped[i])), rotate: 0 }
  }
  const rotate: 45 | 90 | 0 = force === 0 ? 0 : force === 45 || force === 90 ? force : spacing * Math.SQRT1_2 >= lh + 0.1 ? 45 : 90
  const need = rotate === 0 ? widest + 0.8 : rotate === 45 ? (lh + 0.1) / Math.SQRT1_2 : lh + 0.1
  const every = Math.max(1, Math.ceil(need / spacing - 1e-9))
  const ab = abbreviate(names, pt, 24)
  if (every > 1) notes.push(`Every ${every === 2 ? 'second' : `${every}th`} x category is labelled; all categories are in the data files.`)
  const shown = ab.short.map((n, i) => tick(i, n)).filter((_, i) => i % every === 0)
  for (const [s, full] of ab.key) if (shown.some((t) => t.text === s)) notes.push(`${s} = ${full}`)
  return { ticks: shown, rotate }
}

function yCategories(raw: string[], spacing: number, pt: number, maxWidth: number, notes: string[]): Tick[] {
  const names = raw.map(cleanName)
  const every = Math.max(1, Math.ceil((lineHeight(pt) + 0.1) / spacing - 1e-9))
  const ab = abbreviate(names, pt, maxWidth)
  if (every > 1) notes.push(`Every ${every === 2 ? 'second' : `${every}th`} y category is labelled; all categories are in the data files.`)
  const shown = ab.short.map((n, i) => ({ value: i, text: n, lines: [n], math: false })).filter((_, i) => i % every === 0)
  for (const [s, full] of ab.key) if (shown.some((t) => t.text === s)) notes.push(`${s} = ${full}`)
  return shown
}

/** Marker radius on paper (mm), shared with the emitter. */
export const markRadius = (px: number) => Math.min(2.2, Math.max(0.35, px * 0.22))

/** A range of (almost) equal values has no room for ticks: widen it to ±0.5 % around them. */
function widen(a: AxisModel): [number, number] {
  const [lo, hi] = a.domain
  const mag = Math.max(Math.abs(lo), Math.abs(hi))
  return a.kind === 'linear' && !a.categories && mag > 0 && hi - lo < mag * 1e-6 ? [lo - mag * 0.005, hi + mag * 0.005] : [lo, hi]
}

/** Widen linear domains so that annotations beside a point stay inside the axis box. */
function padDomains(m: PlotModel, width: number, height: number, pt: number): { x: [number, number]; y: [number, number] } {
  const x = widen(m.x)
  const y = widen(m.y)
  // markers at the edge of the data are not cut in half by the axis box
  const marks = m.layers.flatMap((l) => (l.type === 'marks' ? l.pts.map((p) => ({ p, r: markRadius(l.size) })) : []))
  for (const [d, a, i, len] of [[x, m.x, 0, width], [y, m.y, 1, height]] as const) {
    if (a.kind !== 'linear' || a.categories || !marks.length) continue
    const span = d[1] - d[0]
    const near = (v: number, edge: number, r: number) => Math.abs(v - edge) / span < (r + 0.3) / len
    if (i === 0 && a.tickText) continue
    if (marks.some((q) => near(q.p[i], d[0], q.r))) d[0] -= (span * 2) / len
    if (marks.some((q) => near(q.p[i], d[1], q.r))) d[1] += (span * 2) / len
  }
  const linear = (a: AxisModel) => a.kind === 'linear' || a.kind === 'hidden'
  const items = m.layers.flatMap((l) => (l.type === 'text' ? l.items : []))
  if (m.x.kind === 'hidden') {
    // node labels beside, above or below the nodes: pad so that none leaves the box
    const side = (anchor: string) => Math.min(width * 0.3, Math.max(2, ...items.filter((t) => t.anchor === anchor).map((t) => textWidth(t.text, pt) + 3.5)))
    const above = Math.max(2, ...items.filter((t) => t.anchor === 'center').map((t) => textWidth(t.text, pt) / 2 + 1))
    const l = Math.max(side('east'), above)
    const r = Math.max(side('west'), above)
    const nodes = m.layers.flatMap((q) => (q.type === 'marks' ? q.pts : []))
    const xs = nodes.map((q) => q[0])
    const ys = nodes.map((q) => q[1])
    if (nodes.length) {
      const sx = (Math.max(...xs) - Math.min(...xs) || 1) / Math.max(1, width - l - r)
      const pad = lineHeight(pt) + 3.5
      const sy = (Math.max(...ys) - Math.min(...ys) || 1) / Math.max(1, height - 2 * pad)
      return { x: [Math.min(...xs) - l * sx, Math.max(...xs) + r * sx], y: [Math.min(...ys) - pad * sy, Math.max(...ys) + pad * sy] }
    }
  }
  if (!items.length || (m.x.categories && m.y.categories)) return { x, y }
  // (not with the panel's own x ticks: their spacing was already chosen for the data range)
  if (linear(m.x) && !m.x.tickText) {
    let left = 0
    let right = 0
    const span = x[1] - x[0] || 1
    for (const t of items) {
      const w = textWidth(t.text, pt) + 1.5
      const p = ((t.x - x[0]) / span) * width
      if (t.anchor === 'west') right = Math.max(right, p + w - width)
      else if (t.anchor === 'east' && !(t.color === '#ffffff')) left = Math.max(left, w - p)
      else if (t.anchor === 'center') {
        left = Math.max(left, w / 2 - p)
        right = Math.max(right, p + w / 2 - width)
      }
    }
    const total = Math.min(left + right, width * 0.6)
    if (total > 0) {
      const unit = span / (width - total)
      const k = total / (left + right)
      x[0] -= left * k * unit
      x[1] += right * k * unit
    }
  }
  if (linear(m.y) && !m.y.categories && items.some((t) => t.anchor === 'center' && t.dy !== 0)) y[1] += ((lineHeight(pt) + 3) / height) * (y[1] - y[0])
  return { x, y }
}

/** Annotation placement: greedy, in data order; an annotation that fits nowhere is left out. */
function placeTexts(m: PlotModel, box: Rect, x: [number, number], y: [number, number], f: Fonts, o: TikzOptions, notes: string[]): { texts: TextItem[]; labels: Label[] } {
  const items = m.layers.flatMap((l) => (l.type === 'text' ? l.items : []))
  const texts: TextItem[] = []
  const labels: Label[] = []
  if (!items.length) return { texts, labels }
  const pos = (a: AxisModel, d: [number, number], v: number) => (a.reverse ? 1 - fraction(a, d, v) : fraction(a, d, v))
  const px = (v: number) => box.x + pos(m.x, x, v) * box.w
  const py = (v: number) => box.y + box.h - pos(m.y, y, v) * box.h
  const heat = !!(m.x.categories && m.y.categories)
  const pt = Math.max(MIN_PT, heat ? f.tick - 1 : f.tick)
  const lh = lineHeight(pt)
  if (heat) {
    const cw = box.w / m.x.categories!.length
    const ch = box.h / m.y.categories!.length
    const fit = o.cellLabels !== 'never' && ch >= lh + 0.1 && items.every((t) => textWidth(t.text, pt) + 0.4 <= cw)
    if (!fit) {
      if (o.cellLabels !== 'never') notes.push('Cell labels are omitted: they do not fit the cells at this size (values are in the data files).')
      return { texts, labels }
    }
  }
  /** distance from the data point that clears the largest marker there (bar ends: 1 mm) */
  const clear = (t: { x: number; y: number }) => 0.6 + Math.max(0.4, ...m.layers.flatMap((l) => (l.type === 'marks' && l.pts.some((p) => p[0] === t.x && p[1] === t.y) ? [markRadius(l.size)] : [])))
  let dropped = 0
  for (const t of items) {
    const w = textWidth(t.text, pt)
    const cx = px(t.x)
    const cy = py(t.y)
    const tries: ['center' | 'west' | 'east', number, number][] = heat
      ? [['center', 0, 0]]
      : t.anchor === 'west' ? [['west', clear(t), 0], ['center', 0, clear(t) + lh / 2], ['center', 0, -clear(t) - lh / 2]] : t.anchor === 'east' ? [['east', -clear(t), 0], ['center', 0, clear(t) + lh / 2], ['center', 0, -clear(t) - lh / 2]] : [['center', 0, clear(t) + lh / 2], ['center', 0, -clear(t) - lh / 2], ['west', clear(t), 0], ['east', -clear(t), 0]]
    let placed = false
    for (const [anchor, dx, dy] of tries) {
      const left = anchor === 'west' ? cx + dx : anchor === 'east' ? cx + dx - w : cx + dx - w / 2
      const poly = rect(left, cy - dy - lh / 2, w, lh)
      if (left < box.x - 0.3 || left + w > box.x + box.w + 0.3 || cy - dy - lh / 2 < box.y - lh || cy - dy + lh / 2 > box.y + box.h + 0.3) continue
      if (labels.some((l) => overlaps(l.poly, poly))) continue
      texts.push({ x: t.x, y: t.y, text: t.text, pt, color: t.color, anchor, dx, dy })
      labels.push({ kind: heat ? 'cell' : 'annotation', text: t.text, pt, poly })
      placed = true
      break
    }
    if (!placed) dropped++
  }
  if (dropped) notes.push(`${dropped} point label${dropped > 1 ? 's' : ''} omitted to avoid overlap (all points are in the data files).`)
  return { texts, labels }
}

/** Points covered by data, in 0..1 axis coordinates (y up), for the inside-legend test. */
function occupied(m: PlotModel, x: [number, number], y: [number, number]): Pt[] {
  const out: Pt[] = []
  const at = (px: number, py: number): Pt => [fraction(m.x, x, px), fraction(m.y, y, py)]
  const path = (pts: number[][]) => {
    for (let i = 0; i < pts.length; i++) {
      if (!pts[i].every(Number.isFinite)) continue
      const a = at(pts[i][0], pts[i][1])
      out.push(a)
      const q = pts[i + 1]
      if (q?.every(Number.isFinite)) {
        const b = at(q[0], q[1])
        for (let s = 1; s < 20; s++) out.push([a[0] + ((b[0] - a[0]) * s) / 20, a[1] + ((b[1] - a[1]) * s) / 20])
      }
    }
  }
  for (const l of m.layers) {
    if (l.type === 'line') path(l.pts)
    else if (l.type === 'segments') path(l.rows)
    else if (l.type === 'area') path(l.pts.map((p) => [p[0], p[1]]))
    else if (l.type === 'marks') out.push(...l.pts.map((p) => at(p[0], p[1])))
    else if (l.type === 'rects') for (const r of l.rects) for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) out.push(at(r[0] + ((r[2] - r[0]) * i) / 6, r[1] + ((r[3] - r[1]) * j) / 6))
  }
  return out
}

export function layoutFigure(models: PlotModel[], opt: TikzOptions, preset: TikzPreset = {}, title = ''): FigureLayout {
  const f = fonts(opt)
  const notes: string[] = []
  const target = TARGETS[opt.target]
  let width: number = opt.target === 'custom' ? opt.customWidth : target.width
  let maxHeight: number = opt.target === 'custom' ? opt.customHeight : target.height

  // ---- orientation from content
  const xCats = Math.max(0, ...models.map((m) => (m.x.categories?.length ?? 0)))
  const yCats = Math.max(0, ...models.map((m) => (m.y.categories?.length ?? 0)))
  const longTime = models.some((m) => /time/i.test(m.x.label))
  const wide = xCats > 12 && xCats > 1.5 * yCats
  const tall = yCats > 20 && yCats > 1.5 * xCats
  const orientation: 'portrait' | 'landscape' = opt.orientation !== 'auto' ? opt.orientation : tall ? 'portrait' : wide || longTime || width >= 150 ? 'landscape' : yCats > 10 ? 'portrait' : 'landscape'
  // A4 targets name their page orientation: it is kept unless the user overrides the orientation
  const page = opt.target === 'a4portrait' || opt.target === 'a4landscape'
  const swap = opt.orientation !== 'auto' && (page || opt.target === 'slide' || opt.target === 'custom') && (opt.orientation === 'landscape') !== width > maxHeight
  if (swap) [width, maxHeight] = [maxHeight, width]
  if (opt.target === 'a4portrait' && opt.orientation === 'auto' && wide) notes.push('This plot has many x categories: A4 landscape would give it more room.')
  const aspectScale = opt.orientation === 'portrait' && !page ? 1.5 : 1

  // ---- legend entries shared by all plots
  const entries: LegendItem[] = []
  for (const m of models)
    for (const e of m.legend)
      if (!entries.some((x) => x.key === e.key)) {
        const i = entries.length
        entries.push({ key: e.key, short: e.key, color: e.color, shape: e.shape, mark: e.mark ?? MARKS[i % MARKS.length], dash: e.dash ? 'dashed' : DASHES[i % DASHES.length], index: i, x: 0, y: 0 })
      }
  const lh = lineHeight(f.legend)
  const maxEntry = Math.min(width - SWATCH - 6, 60)
  const ab = abbreviate(entries.map((e) => e.key), f.legend, maxEntry)
  entries.forEach((e, i) => (e.short = ab.short[i]))
  for (const [s, full] of ab.key) notes.push(`${s} = ${full}`)
  const entryW = entries.length ? Math.max(...entries.map((e) => SWATCH + 1 + textWidth(e.short, f.legend))) + 3 : 0
  const single = models.length === 1
  const numeric = single && !models[0].x.categories && !models[0].y.categories && models[0].x.kind !== 'hidden'
  let position: FigureLayout['legend']['position'] = 'none'
  if (entries.length) {
    const perRow = Math.max(1, Math.floor(width / entryW))
    if (opt.legend === 'auto') position = numeric && entries.length <= 6 ? 'inside' : width >= 150 && entries.length > 8 ? 'right' : Math.ceil(entries.length / perRow) <= 2 ? 'top' : 'bottom'
    else position = opt.legend === 'inside' && !single ? 'top' : opt.legend
  }

  // ---- colour bar
  const bar = models.find((m) => m.colorbar)?.colorbar
  const colormap: ColormapName = opt.colormap !== 'auto' ? opt.colormap : bar?.diverging ? 'blueorange' : 'viridis'
  const barSide = bar ? (opt.colorbar !== 'auto' ? opt.colorbar : width >= 120 || orientation === 'portrait' ? 'right' : 'bottom') : null
  const barExp = bar ? exponentOf([bar.min, bar.max]) : 0
  const barTicksFor = (len: number, horizontal: boolean) => {
    if (!bar) return []
    const a: AxisModel = { kind: 'linear', label: '', domain: [bar.min, bar.max], reverse: false, constant: 1 }
    return numericTicks(a, a.domain, len, horizontal, f.tick, 5).ticks.map((t) => ({ value: t.value, text: t.text }))
  }
  const barLabel = bar ? [bar.label, barExp ? `(×10^${barExp})` : ''].filter(Boolean).join(' ') : ''

  // ---- grid of plots
  const facets = models.length > 1 && models.every((m) => m.facet !== undefined)
  const columns = models.length === 1 ? 1 : facets ? Math.min(models.length, width >= 80 ? 3 : 2) : width >= 150 ? Math.min(models.length, preset.columns ?? 2) : 1
  const rows = Math.ceil(models.length / columns)
  const legendRight = position === 'right' ? entryW + GAP : 0
  const barRight = barSide === 'right' ? 3 + GAP + TICK + PAD + Math.max(0, ...Array.from({ length: 30 }, (_, i) => 22 + 2 * i).flatMap((h) => barTicksFor(h, false)).map((t) => textWidth(t.text, f.tick))) + (barLabel ? Math.ceil(textWidth(barLabel, f.label) / 80) * lineHeight(f.label) + GAP : 0) + GAP : 0

  // left margin: widest y tick label of any plot
  const maxYLabel = Math.min(width * 0.4, 48)
  const yTickWidth = (m: PlotModel) => {
    if (m.x.kind === 'hidden' || m.y.kind === 'hidden') return 0
    if (m.y.categories) return Math.max(0, ...abbreviate((m.y.categoryText ?? m.y.categories).map(cleanName), f.tick, maxYLabel).short.map((s) => textWidth(s, f.tick)))
    // the axis height is not known yet: the widest label over typical heights
    return Math.max(0, ...[14, 25, 40, 60].flatMap((h) => numericTicks(m.y, widen(m.y), h, false, f.tick, opt.yTicks).ticks.map((t) => tickWidth(t, f.tick))))
  }
  const yTickW = Math.max(...models.map(yTickWidth)) + (models.some((m) => !m.y.categories) ? textWidth('0', f.tick) : 0)
  const lineL = lineHeight(f.label)
  const hasY = models.some((m) => m.y.kind !== 'hidden' && (m.y.label || (m.y.kind === 'linear' && exponentOf(m.y.domain))))
  const yLabelLines = hasY ? 2 : 0
  const hidden = models.every((m) => m.x.kind === 'hidden')
  const left = hidden ? 1 : TICK + PAD + yTickW + GAP + yLabelLines * lineL + 0.5
  const rightPad = hidden ? 1 : Math.min(8, Math.max(2, textWidth('0000', f.tick) / 2 + 0.5))
  const panelW = (width - legendRight - barRight) / columns
  let axisW = Math.max(MIN_AXIS, panelW - left - rightPad)
  const hsep = rightPad + left

  // ---- x axes (need the axis width only)
  const xAxes = models.map((m) => {
    const local: string[] = []
    if (m.x.kind === 'hidden') return { ticks: [] as Tick[], rotate: 0 as 0 | 45 | 90, exponent: 0, notes: local }
    if (m.x.categories) return { ...xCategories(m.x.categoryText ?? m.x.categories, axisW / m.x.categories.length, f.tick, opt.xRotate, local), exponent: 0, notes: local }
    if (m.x.ticks && m.x.tickText) {
      // the panel's own labels (time points) are categories at numeric positions: rotate before thinning
      const [lo, hi] = m.x.domain
      const gaps = m.x.ticks.map((v, i) => (i ? v - m.x.ticks![i - 1] : Infinity))
      const spacing = (Math.min(...gaps, hi - lo) / (hi - lo || 1)) * axisW
      const c = xCategories(m.x.tickText, spacing, f.tick, opt.xRotate, local)
      return { ticks: c.ticks.map((t) => ({ ...t, value: m.x.ticks![t.value] })), rotate: c.rotate, exponent: 0, notes: local }
    }
    const t = numericTicks(m.x, widen(m.x), axisW, true, f.tick, opt.xTicks)
    const rotate = (opt.xRotate === 45 || opt.xRotate === 90 ? opt.xRotate : 0) as 0 | 45 | 90
    return { ticks: t.ticks, rotate, exponent: t.exponent, notes: local }
  })
  for (const a of xAxes) notes.push(...a.notes)
  const extentBelow = (t: Tick, rotate: number) => (rotate === 0 ? tickHeight(t, f.tick) : rotate === 90 ? tickWidth(t, f.tick) : (tickWidth(t, f.tick) + lineHeight(f.tick)) * Math.SQRT1_2)
  const xTickH = Math.max(0, ...xAxes.map((a) => Math.max(0, ...a.ticks.map((t) => extentBelow(t, a.rotate)))))
  const withExp = (label: string, e: number) => [label, e ? `(×10^${e})` : ''].filter(Boolean).join(' ')
  const xLabelLines = models.map((m, i) => (m.x.kind !== 'hidden' && withExp(m.x.label, xAxes[i].exponent) ? wrap(withExp(m.x.label, xAxes[i].exponent), f.label, axisW) : []))
  const xLabelH = Math.max(...xLabelLines.map((l) => l.length)) * lineL
  const titles = models.map((m) => {
    const t = [m.title, m.facet].filter(Boolean).join(' · ')
    return t ? wrap(t, f.label, axisW) : []
  })
  const titleH = Math.max(...titles.map((t) => t.length)) * lineL
  const bottom = hidden ? 1 : TICK + xPad(f.tick) + xTickH + (xLabelH ? GAP + xLabelH : 0) + 0.5
  const top = (titleH ? titleH + GAP : 0) + lineHeight(f.tick) * 0.7
  const vsep = bottom + top + GAP

  // ---- figure title, legend above or below
  const figTitle = opt.title && title ? wrap(title, f.title, width - 4) : []
  const figTitleH = figTitle.length ? figTitle.length * lineHeight(f.title) + GAP : 0
  const perRow = entries.length ? Math.max(1, Math.min(entries.length, Math.floor(width / entryW))) : 1
  const legendRows = Math.ceil(entries.length / perRow)
  const legendH = position === 'top' || position === 'bottom' ? legendRows * (lh + 0.6) + GAP : 0
  const barBottomH = barSide === 'bottom' ? 3 + TICK + PAD + lineHeight(f.tick) + (barLabel ? lineL : 0) + 2 * GAP : 0
  const fixed = figTitleH + legendH + barBottomH + rows * top + rows * bottom + (rows - 1) * GAP

  // ---- axis heights
  const minRow = lineHeight(f.tick) + 0.2
  const wanted = models.map((m) => {
    if (m.y.categories) {
      // heat maps with wide cells get taller rows, so that a few rows do not become a thin strip
      const cell = m.x.categories ? Math.min(7, (axisW / m.x.categories.length) * 0.6) : 0
      return Math.max(MIN_AXIS, m.y.categories.length * Math.max(minRow, preset.rowMm ?? 4, cell) * (aspectScale === 1 ? 1 : 1.3))
    }
    if (m.x.kind === 'hidden') {
      const n = new Set(m.layers.flatMap((l) => (l.type === 'marks' ? l.pts.map((p) => p[1]) : []))).size
      return Math.max(40, n * Math.max(minRow + 1, preset.rowMm ?? 5.5))
    }
    if (m.square) return Math.min(axisW, 110) * (aspectScale === 1 ? 1 : 1.1)
    return Math.max(MIN_AXIS, Math.min(axisW, 130) * (preset.aspect ?? 0.62) * aspectScale)
  })
  const perRowWanted = Array.from({ length: rows }, (_, r) => Math.max(...wanted.slice(r * columns, (r + 1) * columns)))
  const total = perRowWanted.reduce((a, b) => a + b, 0)
  const room = Math.max(rows * MIN_AXIS, maxHeight - fixed)
  const shrink = Math.min(1, room / total)
  // an axis is never shorter than the longest word of its y label
  const labelWord = Math.max(0, ...models.flatMap((m) => (m.y.kind === 'hidden' ? [] : withExp(m.y.label, m.y.kind === 'linear' ? exponentOf(m.y.domain) : 0).split(' ').map((w) => textWidth(w, f.label) + 1))))
  const heights = perRowWanted.map((h) => Math.max(MIN_AXIS, labelWord, h * shrink))
  const square = single && models[0].square
  if (square) axisW = Math.min(axisW, heights[0])

  // ---- panels
  const labels: Label[] = []
  const panels: PanelLayout[] = []
  const x0 = square ? left + Math.max(0, (panelW - left - rightPad - axisW) / 2) : left
  let yTop = figTitleH + (position === 'top' ? legendH : 0) + top
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const i = r * columns + c
      const m = models[i]
      if (!m) continue
      const box: Rect = { x: x0 + c * (axisW + hsep), y: yTop, w: axisW, h: heights[r] }
      const dom = padDomains(m, box.w, box.h, f.tick)
      const yn: string[] = []
      let yTicks: Tick[] = []
      let yExp = 0
      if (m.y.kind !== 'hidden' && m.x.kind !== 'hidden') {
        if (m.y.categories) yTicks = yCategories(m.y.categoryText ?? m.y.categories, box.h / m.y.categories.length, f.tick, maxYLabel, yn)
        else {
          const t = numericTicks(m.y, dom.y, box.h, false, f.tick, opt.yTicks)
          yTicks = t.ticks
          yExp = t.exponent
        }
      }
      notes.push(...yn)
      const xa = xAxes[i]
      const xTicks = m.x.categories || m.x.ticks ? xa.ticks : m.x.kind === 'hidden' ? [] : numericTicks(m.x, dom.x, box.w, true, f.tick, opt.xTicks).ticks
      const yLabel = m.y.kind !== 'hidden' ? withExp(m.y.label, yExp) : ''
      let yLines = yLabel ? wrap(yLabel, f.label, box.h + top) : []
      if (yLines.length > 2) yLines = [yLines[0], yLines.slice(1).join(' ')]
      const yTickExtent = Math.max(0, ...yTicks.map((t) => tickWidth(t, f.tick)))
      const pl: PanelLayout = {
        box,
        titleLines: titles[i],
        x: { domain: dom.x, ticks: xTicks, rotate: xa.rotate, exponent: xa.exponent, labelLines: xLabelLines[i], labelOffset: TICK + xPad(f.tick) + xTickH + GAP },
        y: { domain: dom.y, ticks: yTicks, rotate: 0, exponent: yExp, labelLines: yLines, labelOffset: TICK + PAD + yTickExtent + GAP },
        texts: [],
      }
      // ---- label boxes of this panel
      const along = (a: AxisModel, d: [number, number], v: number) => (a.reverse ? 1 - fraction(a, d, v) : fraction(a, d, v))
      for (const t of pl.x.ticks) {
        const cx = box.x + along(m.x, dom.x, t.value) * box.w
        const cy = box.y + box.h + TICK + xPad(f.tick)
        const w = tickWidth(t, f.tick)
        const h = tickHeight(t, f.tick)
        let poly: Pt[]
        if (pl.x.rotate === 0) poly = rect(cx - w / 2, cy, w, h)
        else if (pl.x.rotate === 90) poly = rect(cx - h / 2, cy, h, w)
        else {
          const k = Math.SQRT1_2
          poly = [[cx, cy], [cx - w * k, cy + w * k], [cx - w * k + h * k, cy + w * k + h * k], [cx + h * k, cy + h * k]]
        }
        labels.push({ kind: 'tick', text: t.text, pt: f.tick, poly })
      }
      for (const t of pl.y.ticks) {
        const w = tickWidth(t, f.tick)
        const h = tickHeight(t, f.tick)
        const cy = box.y + box.h - along(m.y, dom.y, t.value) * box.h
        labels.push({ kind: 'tick', text: t.text, pt: f.tick, poly: rect(box.x - TICK - PAD - w, cy - h / 2, w, h) })
      }
      pl.x.labelLines.forEach((line, k) => {
        const w = textWidth(line, f.label)
        labels.push({ kind: 'axis', text: line, pt: f.label, poly: rect(box.x + box.w / 2 - w / 2, box.y + box.h + pl.x.labelOffset + k * lineL, w, lineL) })
      })
      pl.y.labelLines.forEach((line, k) => {
        const w = textWidth(line, f.label)
        const xl = box.x - pl.y.labelOffset - (pl.y.labelLines.length - k) * lineL
        labels.push({ kind: 'axis', text: line, pt: f.label, poly: rect(xl, box.y + box.h / 2 - w / 2, lineL, w) })
      })
      pl.titleLines.forEach((line, k) => {
        const w = textWidth(line, f.label)
        labels.push({ kind: 'title', text: line, pt: f.label, poly: rect(box.x + box.w / 2 - w / 2, box.y - GAP / 2 - lineHeight(f.tick) / 2 - (pl.titleLines.length - k) * lineL, w, lineL) })
      })
      const placed = placeTexts(m, box, dom.x, dom.y, f, opt, notes)
      pl.texts = placed.texts
      labels.push(...placed.labels)
      panels.push(pl)
    }
    yTop += heights[r] + bottom + GAP + top
  }
  const last = panels[panels.length - 1].box
  const gridBottom = Math.max(...panels.map((p) => p.box.y + p.box.h)) + bottom
  const gridRight = Math.max(...panels.map((p) => p.box.x + p.box.w))
  const gridTop = panels[0].box.y

  figTitle.forEach((line, k) => {
    const w = textWidth(line, f.title)
    labels.push({ kind: 'title', text: line, pt: f.title, poly: rect(width / 2 - w / 2, k * lineHeight(f.title), w, lineHeight(f.title)) })
  })

  // ---- colour bar
  let colorbar: ColorbarLayout | null = null
  if (bar && barSide) {
    const vertical = barSide === 'right'
    const b0 = panels[0].box
    const box: Rect = vertical
      ? { x: gridRight + rightPad + GAP, y: gridTop, w: 3, h: Math.min(80, Math.max(22, Math.min(60, last.y + last.h - gridTop), textWidth(barLabel, f.label) + 1)) }
      : { x: b0.x, y: gridBottom + GAP, w: Math.min(gridRight - b0.x, 80), h: 3 }
    const ticks = barTicksFor(vertical ? box.h : box.w, !vertical)
    const labelLines = barLabel ? wrap(barLabel, f.label, vertical ? box.h : box.w) : []
    colorbar = { box, vertical, min: bar.min, max: bar.max, ticks, labelLines, colormap, reverse: bar.reverse }
    const tw = Math.max(0, ...ticks.map((t) => textWidth(t.text, f.tick)))
    for (const t of ticks) {
      const p = (t.value - bar.min) / (bar.max - bar.min || 1)
      const w = textWidth(t.text, f.tick)
      const h = lineHeight(f.tick)
      labels.push({ kind: 'colorbar', text: t.text, pt: f.tick, poly: vertical ? rect(box.x + box.w + TICK + PAD, box.y + box.h * (1 - p) - h / 2, w, h) : rect(box.x + box.w * p - w / 2, box.y + box.h + TICK + PAD, w, h) })
    }
    labelLines.forEach((line, k) => {
      const w = textWidth(line, f.label)
      labels.push({ kind: 'colorbar', text: line, pt: f.label, poly: vertical ? rect(box.x + box.w + TICK + PAD + tw + GAP + k * lineL, box.y + box.h / 2 - w / 2, lineL, w) : rect(box.x + box.w / 2 - w / 2, box.y + box.h + TICK + PAD + lineHeight(f.tick) + GAP / 2 + k * lineL, w, lineL) })
    })
  }

  // ---- legend
  let legendBox: Rect | null = null
  const stack = (x: number, y: number, cols: number) => {
    entries.forEach((e, i) => {
      e.x = x + (i % cols) * entryW
      e.y = y + Math.floor(i / cols) * (lh + 0.6) + lh / 2
    })
    legendBox = { x, y, w: cols * entryW, h: Math.ceil(entries.length / cols) * (lh + 0.6) }
  }
  if (position === 'inside') {
    const p = panels[0]
    const w = entryW
    const h = entries.length * (lh + 0.6)
    const pts = occupied(models[0], p.x.domain, p.y.domain)
    const corners: [number, number][] = [[1, 1], [0, 1], [1, 0], [0, 0]]
    const free = w <= p.box.w * 0.55 && h <= p.box.h * 0.55 ? corners.find(([cx, cy]) => {
      const fx = cx ? 1 - (w + 1.5) / p.box.w : 0
      const fy = cy ? 1 - (h + 1.5) / p.box.h : 0
      const hit = pts.some(([a, b]) => {
        const u = models[0].x.reverse ? 1 - a : a
        const v = models[0].y.reverse ? 1 - b : b
        return u >= fx && u <= fx + (w + 1.5) / p.box.w && v >= fy && v <= fy + (h + 1.5) / p.box.h
      })
      const poly = rect(p.box.x + (cx ? p.box.w - w - 1 : 1), p.box.y + (cy ? 1 : p.box.h - h - 1), w, h)
      return !hit && !labels.some((l) => overlaps(l.poly, poly))
    }) : undefined
    if (free) stack(p.box.x + (free[0] ? p.box.w - w - 1 : 1), p.box.y + (free[1] ? 1 : p.box.h - h - 1), 1)
    else {
      // no free corner: below the axes
      return layoutFigure(models, { ...opt, legend: Math.ceil(entries.length / perRow) <= 2 ? 'top' : 'bottom' }, preset, title)
    }
  } else if (position === 'top') stack(Math.max(0, (width - Math.min(perRow, entries.length) * entryW) / 2), figTitleH, perRow)
  else if (position === 'bottom') stack(Math.max(0, (width - Math.min(perRow, entries.length) * entryW) / 2), (colorbar && !colorbar.vertical ? gridBottom + barBottomH : gridBottom) + GAP, perRow)
  else if (position === 'right') stack(width - entryW, gridTop, 1)
  for (const e of entries) labels.push({ kind: 'legend', text: e.short, pt: f.legend, poly: rect(e.x + SWATCH + 1, e.y - lh / 2, textWidth(e.short, f.legend), lh) })

  const height = Math.max(...labels.map((l) => Math.max(...l.poly.map((p) => p[1]))), ...panels.map((p) => p.box.y + p.box.h + 0.5), colorbar ? colorbar.box.y + colorbar.box.h : 0) + 0.5
  if (height > maxHeight + 0.5) notes.push(`The figure is ${height.toFixed(0)} mm high, more than the ${maxHeight} mm of the target: choose a larger target or a smaller font.`)

  return {
    width, height, maxHeight, orientation, fonts: f, columns, rows, hsep, vsep, panels,
    title: figTitle.length ? { lines: figTitle, x: width / 2, y: 0 } : null,
    legend: { items: entries, position, box: legendBox },
    colorbar, colormap,
    cellLabels: panels.some((p, i) => !!models[i].x.categories && p.texts.length > 0),
    labels,
    notes: [...new Set(notes)],
  }
}
