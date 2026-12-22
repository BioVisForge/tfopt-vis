/**
 * Captured plot specification → plain data (no LaTeX, no geometry). Channel accessors are evaluated
 * exactly as the screen marks evaluate them; nothing is read from the rendered SVG.
 */
import { confidenceInterval } from 'svelteplot/helpers/math.js'
import type { MarkSpec, PlotSpec } from '../plot/spec'
import { nameFormats } from '../plot/context'
import { linregress } from '../transforms/stats'
import { boxStats } from '../transforms/box'
import { cssToHex } from './color'
import { differencePolygons } from './geometry'

export interface AxisModel {
  kind: 'linear' | 'log' | 'symlog' | 'band' | 'hidden'
  label: string
  domain: [number, number]
  categories?: string[]
  /** how the categories are written, when not as they are (gene symbols for ids) */
  categoryText?: string[]
  reverse: boolean
  /** ticks and their labels chosen by the panel; empty = the layout chooses */
  ticks?: number[]
  tickText?: string[]
  /** every plotted value is a whole number: ticks stay whole */
  integer?: boolean
  /** symlog constant */
  constant: number
}

export type Layer =
  | { type: 'line'; pts: number[][]; color: string; width: number; dash?: string; opacity: number; key?: string; step?: string }
  | { type: 'marks'; pts: number[][]; color: string; edge?: string; mark: string; size: number; opacity: number; key?: string }
  | { type: 'area'; pts: number[][]; color: string; opacity: number }
  | { type: 'segments'; rows: number[][]; color: string; width: number; dash?: string; opacity: number }
  | { type: 'bars'; pts: number[][]; color: string; edge?: string; key?: string; barWidth: number }
  | { type: 'rects'; rects: [number, number, number, number][]; color: string; key?: string }
  | { type: 'box'; position: number; stats: ReturnType<typeof boxStats>; color: string }
  /** one cell per (x, y) category or grid position; value NaN = empty, key = categorical fill */
  | { type: 'cells'; cells: { x: number; y: number; value: number; key?: string }[] }
  | { type: 'text'; items: { x: number; y: number; text: string; color?: string; anchor: string; dx: number; dy: number; fixed: boolean }[] }
  | { type: 'arrows'; arrows: number[][]; color: string }

export interface PlotModel {
  title: string
  x: AxisModel
  y: AxisModel
  layers: Layer[]
  grid: { x: boolean; y: boolean }
  /** categorical legend (key → colour); empty when the panel shows none */
  legend: { key: string; color: string; shape: 'line' | 'mark' | 'fill'; mark?: string; dash?: string }[]
  colorbar?: { min: number; max: number; label: string; diverging: boolean; reverse: boolean }
  /** equal axis units on screen (observed vs estimated) */
  square: boolean
  /** facet column title */
  facet?: string
}

type Acc = (d: any, i: number) => unknown

/** Channel accessor with SveltePlot semantics: field name, function, or constant. */
export function accessor(v: unknown, data?: any[]): Acc | null {
  if (v === undefined || v === null) return null
  if (typeof v === 'function') return v as Acc
  if (typeof v === 'string' && data && data.length && v in (data[0] ?? {})) return (d) => d[v]
  if (typeof v === 'string' && data && data.length && typeof data[0] === 'object') return () => v
  if (typeof v === 'string') return (d) => (d && typeof d === 'object' && v in d ? d[v] : v)
  return () => v
}

const constNum = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

function isColor(v: unknown): v is string {
  return typeof v === 'string' && (/^#[0-9a-fA-F]{3,8}$/.test(v) || /^rgba?\(/.test(v) || v.startsWith('var(') || (/^[a-z]+$/.test(v) && cssToHex(v) !== null))
}

function axis(spec: PlotSpec, k: 'x' | 'y'): AxisModel {
  const o = ((spec.options() as any)[k] ?? {}) as Record<string, any>
  const s = spec.scales[k]
  const label = o.label === false ? '' : String(typeof o.label === 'string' ? o.label : (s?.label ?? ''))
  const base = { label, reverse: false, constant: Number(o.constant ?? 1) || 1 }
  if (s && ['band', 'point', 'ordinal'].includes(s.type)) {
    const categories = (s.domain as unknown[]).map(String)
    // categories read top to bottom on screen
    const categoryText = typeof o.tickFormat === 'function' && nameFormats.has(o.tickFormat) ? categories.map((c, i) => String(o.tickFormat(c, i, categories))) : undefined
    return { ...base, kind: o.axis === false ? 'hidden' : 'band', domain: [-0.5, categories.length - 0.5], categories, ...(categoryText ? { categoryText } : {}), reverse: k === 'y' }
  }
  const d = ((s?.domain ?? [0, 1]) as unknown[]).map(Number)
  const lo = Math.min(...d)
  const hi = Math.max(...d)
  const kind = o.axis === false ? 'hidden' : s?.type === 'log' ? 'log' : s?.type === 'symlog' ? 'symlog' : 'linear'
  const out: AxisModel = { ...base, kind, domain: [lo, hi], reverse: d[0] > d[d.length - 1] }
  const ticks = Array.isArray(o.ticks) ? o.ticks.map(Number).filter((t: number) => t >= lo && t <= hi) : null
  if (ticks?.length) {
    out.ticks = ticks
    if (typeof o.tickFormat === 'function') out.tickText = ticks.map((t: number, i: number) => String(o.tickFormat(t, i, ticks)))
  }
  return out
}

function coord(a: AxisModel, v: unknown): number {
  if (a.categories) return a.categories.indexOf(String(v))
  if (v === null || v === undefined || v === '') return NaN
  return Number(v)
}

/** Largest-triangle-three-buckets and geometry helpers live in ./geometry. */
const continuousColor = (spec: PlotSpec) => !!spec.scales.color && !['ordinal', 'categorical', 'band', 'point'].includes(spec.scales.color.type)

function resolveColor(v: unknown, spec: PlotSpec): string {
  if (isColor(v)) return cssToHex(v) ?? '#333333'
  const fn = spec.scales.color?.fn as ((x: unknown) => unknown) | undefined
  if (fn && v !== undefined && v !== null) {
    const r = fn(v)
    if (typeof r === 'string') return cssToHex(r) ?? '#333333'
  }
  return '#333333'
}

function inFacet(props: Record<string, any>, data: any[], fx: unknown): any[] {
  let out = data
  const a = accessor(props.fx, data)
  if (fx !== undefined && a) out = out.filter((d, i) => String(a(d, i)) === String(fx))
  if (typeof props.filter === 'function') out = out.filter(props.filter)
  return out
}

function group<T>(data: T[], key: (d: T, i: number) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  data.forEach((d, i) => {
    const k = key(d, i)
    ;(m.get(k) ?? m.set(k, []).get(k)!).push(d)
  })
  return m
}

const GLYPH: Record<string, string> = { square: 'square*', diamond: 'diamond*', triangle: 'triangle*', times: 'x', circle: '*', line: '|' }

function layersOf(m: MarkSpec, spec: PlotSpec, X: AxisModel, Y: AxisModel, fx: unknown): Layer[] {
  const props = m.props()
  const all: any[] = Array.isArray(props.data) ? props.data : []
  const data = inFacet(props, all, fx)
  const ax = (k: string, fallback?: unknown) => accessor(props[k] ?? fallback, all)
  const out: Layer[] = []
  const strokeColor = (d: unknown) => (isColor(d) ? (cssToHex(d) ?? d) : '#333333')
  switch (m.kind) {
    case 'Line': {
      const x = ax('x')!
      const y = ax('y')!
      const z = ax('z')
      const s = accessor(props.stroke, all)
      const dashes = typeof props.strokeDasharray === 'function' ? props.strokeDasharray : null
      const groups = group(data, (d, i) => (z ? String(z(d, i)) : s && !isColor(props.stroke) ? String(s(d, i)) : '_'))
      for (const g of groups.values()) {
        const sv = s ? s(g[0], 0) : '#333333'
        const pts = g.map((d, i) => [coord(X, x(d, i)), coord(Y, y(d, i))])
        if (props.sort == null) pts.sort((a, b) => a[0] - b[0])
        const dash = dashes ? String(dashes(g[0])) : typeof props.strokeDasharray === 'string' ? props.strokeDasharray : undefined
        const key = s && typeof props.stroke !== 'function' && !isColor(props.stroke) && sv != null && !isColor(sv) ? String(sv) : undefined
        out.push({ type: 'line', pts, color: resolveColor(sv, spec), width: constNum(props.strokeWidth, 1.5), dash: dash === 'none' ? undefined : dash, opacity: constNum(props.strokeOpacity, constNum(props.opacity, 1)), key, step: typeof props.curve === 'string' && props.curve.startsWith('step') ? props.curve : undefined })
      }
      return out
    }
    case 'Dot':
    case 'CustomMark': {
      const x = ax('x')!
      const y = ax('y', 0)!
      const fill = props.fill ?? (m.kind === 'CustomMark' ? '#d62728' : null)
      const colour = accessor(fill ?? props.stroke ?? '#333333', all)!
      const r = m.kind === 'CustomMark' ? () => 8 : typeof props.r === 'number' ? () => props.r as number : typeof props.r === 'function' ? (d: any) => Number(props.r(d)) : () => 3
      const symbol = typeof props.symbol === 'function' ? props.symbol : () => props.symbol
      const shapeOf = (d: unknown) => (m.kind === 'CustomMark' ? (({ ring: 'o', cross: 'x', triangle: 'triangle*' }) as Record<string, string>)[m.glyph ?? ''] ?? 'o' : (GLYPH[String(symbol(d))] ?? (fill ? '*' : 'o')))
      const edgeAcc = typeof props.stroke === 'function' ? props.stroke : () => props.stroke
      const items = data.map((d, i) => ({ d, pt: [coord(X, x(d, i)), coord(Y, y(d, i))], v: colour(d, i), mark: shapeOf(d), size: Number(r(d)) || 3, edge: edgeAcc(d) }))
      for (const g of group(items, (t) => `${String(t.v)}|${t.mark}|${t.size}|${String(t.edge)}`).values()) {
        const t = g[0]
        const key = typeof t.v === 'string' && !isColor(t.v) ? t.v : undefined
        const color = m.kind === 'CustomMark' ? '#1b1f27' : resolveColor(t.v, spec)
        out.push({ type: 'marks', pts: g.map((q) => q.pt), color, edge: isColor(t.edge) ? strokeColor(t.edge) : undefined, mark: t.mark, size: t.size, opacity: constNum(props.fillOpacity, constNum(props.opacity, 1)), key })
      }
      return out
    }
    case 'AreaY': {
      const x = ax('x')!
      const y1 = ax('y1') ?? (() => 0)
      const y2 = ax('y2') ?? ax('y')!
      const z = ax('z')
      const fill = accessor(props.fill ?? '#999999', all)!
      for (const g of group(data, (d, i) => (z ? String(z(d, i)) : '_')).values()) {
        const pts = g.map((d, i) => [coord(X, x(d, i)), Number(y1(d, i)), Number(y2(d, i))]).sort((a, b) => a[0] - b[0])
        const segs: number[][][] = [[]]
        for (const q of pts) {
          if (q.every(Number.isFinite)) segs[segs.length - 1].push(q)
          else if (segs[segs.length - 1].length) segs.push([])
        }
        for (const s of segs.filter((s) => s.length > 1)) {
          out.push({ type: 'area', pts: [...s.map((q) => [q[0], q[2]]), ...[...s].reverse().map((q) => [q[0], q[1]])], color: resolveColor(fill(g[0], 0), spec), opacity: constNum(props.fillOpacity, constNum(props.opacity, 1)) })
        }
      }
      return out
    }
    case 'DifferenceY': {
      const x = ax('x')!
      const y1 = ax('y1')!
      const y2 = ax('y2')!
      const pts = data.map((d, i) => [coord(X, x(d, i)), Number(y1(d, i)), Number(y2(d, i))]).sort((a, b) => a[0] - b[0])
      for (const poly of differencePolygons(pts.map((q) => q[0]), pts.map((q) => q[1]), pts.map((q) => q[2])))
        out.push({ type: 'area', pts: poly.pts, color: resolveColor(poly.sign > 0 ? (props.positiveFill ?? 'red') : (props.negativeFill ?? 'blue'), spec), opacity: constNum(props.fillOpacity, 1) })
      return out
    }
    case 'BoxY': {
      const x = ax('x')!
      const y = ax('y')!
      for (const [k, g] of group(data, (d, i) => String(x(d, i))))
        out.push({ type: 'box', position: coord(X, k), stats: boxStats(g.map((d, i) => Number(y(d, i)))), color: isColor(props.fill) ? resolveColor(props.fill, spec) : '#bcd4ec' })
      return out
    }
    case 'RuleX':
    case 'RuleY': {
      const isX = m.kind === 'RuleX'
      const pos = accessor(props[isX ? 'x' : 'y'] ?? ((d: unknown) => d), all)!
      const a1 = ax(isX ? 'y1' : 'x1')
      const a2 = ax(isX ? 'y2' : 'x2')
      const S = isX ? X : Y
      const O = isX ? Y : X
      const rows: number[][] = []
      const items = all.length ? data : [null]
      items.forEach((d, i) => {
        const v = coord(S, all.length ? pos(d, i) : props[isX ? 'x' : 'y'])
        const lo = a1 ? coord(O, a1(d, i)) : O.domain[0]
        const hi = a2 ? coord(O, a2(d, i)) : O.domain[1]
        if (!Number.isFinite(v)) return
        rows.push(isX ? [v, lo] : [lo, v], isX ? [v, hi] : [hi, v], [NaN, NaN])
      })
      if (rows.length) out.push({ type: 'segments', rows, color: isColor(props.stroke) ? resolveColor(props.stroke, spec) : '#333333', width: constNum(props.strokeWidth, 1), dash: typeof props.strokeDasharray === 'string' ? props.strokeDasharray : undefined, opacity: constNum(props.opacity, 1) })
      return out
    }
    case 'RegressionY': {
      const x = ax('x')!
      const y = ax('y')!
      const pairs = data.map((d, i) => [Number(x(d, i)), Number(y(d, i))]).filter((p) => p.every(Number.isFinite))
      if (pairs.length < 2) return out
      const xs = pairs.map((p) => p[0])
      const ys = pairs.map((p) => p[1])
      const lr = linregress(xs, ys)
      const predict = (v: number) => lr.intercept + lr.slope * v
      const lo = Math.min(...xs)
      const hi = Math.max(...xs)
      const grid = Array.from({ length: 41 }, (_, i) => lo + ((hi - lo) * i) / 40)
      const color = isColor(props.stroke) ? resolveColor(props.stroke, spec) : '#000000'
      const conf = props.confidence === false ? null : constNum(props.confidence, 0.99)
      if (conf !== null && xs.length > 2) {
        const band = confidenceInterval(xs.map((v, i) => ({ x: v, y: ys[i] })), predict, 1 - conf)
        const b = grid.map((g) => band(g))
        out.push({ type: 'area', pts: [...b.map((q) => [q.x, q.right]), ...[...b].reverse().map((q) => [q.x, q.left])], color, opacity: 0.15 })
      }
      out.push({ type: 'line', pts: grid.map((g) => [g, predict(g)]), color, width: 1.5, opacity: 1 })
      return out
    }
    case 'Vector':
      return [{ type: 'arrows', arrows: data.filter((d) => 'x1' in d).map((d) => [Number(d.x), Number(d.y), Number(d.x1), Number(d.y1)]), color: isColor(props.stroke) ? resolveColor(props.stroke, spec) : '#444444' }]
    case 'Cell':
    case 'Raster': {
      const x = ax('x')!
      const y = ax('y')!
      const v = ax('fill')!
      const cells = data.map((d, i) => {
        const raw = v(d, i)
        const categorical = typeof raw === 'string'
        return { x: coord(X, x(d, i)), y: coord(Y, y(d, i)), value: categorical || raw === null || raw === undefined ? NaN : Number(raw), key: categorical ? raw : undefined }
      })
      return [{ type: 'cells', cells }]
    }
    case 'BarX': {
      const x = ax('x')!
      const y = ax('y')!
      const fill = accessor(props.fill ?? '#4682b4', all)!
      // stacked parts: SveltePlot stacks bars of one row in data order, positive and negative apart
      const pos = new Map<number, number>()
      const neg = new Map<number, number>()
      const stacked = data.map((d, i) => {
        const v = Number(x(d, i))
        const row = coord(Y, y(d, i))
        const acc = v >= 0 ? pos : neg
        const from = acc.get(row) ?? 0
        acc.set(row, from + (Number.isFinite(v) ? v : 0))
        return { from, to: from + v, row, k: String(fill(d, i)) }
      })
      const rows = new Set(stacked.map((s) => s.row))
      const isStacked = rows.size < stacked.length
      for (const [k, g] of group(stacked, (s) => s.k)) {
        const key = !isColor(k) ? k : undefined
        const color = resolveColor(k, spec)
        if (isStacked) out.push({ type: 'rects', rects: g.filter((s) => Number.isFinite(s.to)).map((s) => [s.from, s.row - 0.4, s.to, s.row + 0.4]), color, key })
        else out.push({ type: 'bars', pts: g.map((s) => [s.to, s.row]), color, edge: isColor(props.stroke) ? resolveColor(props.stroke, spec) : undefined, key, barWidth: 0.8 })
      }
      return out
    }
    case 'RectY': {
      const x1 = ax('x1')!
      const x2 = ax('x2')!
      const y1 = ax('y1') ?? (() => 0)
      const y2 = ax('y2') ?? ax('y')!
      const fill = accessor(props.fill ?? '#7aa6d6', all)!
      for (const [k, g] of group(data, (d, i) => String(fill(d, i)))) {
        const rects = g.map((d, i) => [Number(x1(d, i)), Number(typeof props.y1 === 'number' ? props.y1 : y1(d, i)), Number(x2(d, i)), Number(y2(d, i))] as [number, number, number, number]).filter((r) => r.every(Number.isFinite))
        out.push({ type: 'rects', rects, color: resolveColor(k, spec), key: !isColor(k) ? k : undefined })
      }
      return out
    }
    case 'Text': {
      const x = ax('x')!
      const y = ax('y')!
      const t = accessor(props.text, all)!
      const fill = typeof props.fill === 'function' ? props.fill : () => props.fill
      const items = data.map((d, i) => ({
        x: coord(X, x(d, i)),
        y: typeof props.y === 'number' ? props.y : coord(Y, y(d, i)),
        text: String(t(d, i) ?? ''),
        color: isColor(fill(d)) ? resolveColor(fill(d), spec) : undefined,
        anchor: props.textAnchor === 'start' ? 'west' : props.textAnchor === 'end' ? 'east' : 'center',
        dx: constNum(props.dx, 0),
        dy: constNum(props.dy, 0),
        fixed: false,
      })).filter((i) => Number.isFinite(i.x) && Number.isFinite(i.y) && i.text !== '')
      return [{ type: 'text', items }]
    }
    case 'FastLines': {
      const xs = props.xs as Float64Array
      const ys = props.ys as Float64Array
      const starts = props.starts as Int32Array
      const rows: number[][] = []
      for (let s = 0; s < starts.length; s++) {
        for (let i = starts[s]; i < (s + 1 < starts.length ? starts[s + 1] : xs.length); i++) rows.push([xs[i], ys[i]])
        rows.push([NaN, NaN])
      }
      return [{ type: 'segments', rows, color: resolveColor(props.stroke, spec), width: constNum(props.width, 0.6), opacity: constNum(props.opacity, 1) }]
    }
  }
  return [] // Rect and Brush are interaction overlays
}

function whole(a: AxisModel, layers: Layer[], i: 0 | 1): AxisModel {
  const values = layers.flatMap((l) => (l.type === 'marks' || l.type === 'line' ? l.pts.map((p) => p[i]) : [])).filter(Number.isFinite)
  return a.kind === 'linear' && values.length > 0 && values.every(Number.isInteger) ? { ...a, integer: true } : a
}

/** One model per plot; a faceted plot gives one model per facet column. */
export function plotModels(spec: PlotSpec): PlotModel[] {
  const o = spec.options() as Record<string, any>
  const X = axis(spec, 'x')
  const Y = axis(spec, 'y')
  const facets: unknown[] = spec.scales.fx?.domain?.length ? (spec.scales.fx.domain as unknown[]) : [undefined]
  const colorOpt = (o.color ?? {}) as Record<string, any>
  const cscale = spec.scales.color
  return facets.map((fx) => {
    const layers = spec.marks.flatMap((m) => layersOf(m, spec, X, Y, fx))
    const legend: PlotModel['legend'] = []
    if (colorOpt.legend && !continuousColor(spec)) {
      for (const l of layers) {
        if (l.type === 'cells') {
          for (const c of l.cells) if (c.key !== undefined && !legend.some((e) => e.key === c.key)) legend.push({ key: c.key, color: resolveColor(c.key, spec), shape: 'fill' })
        } else if ('key' in l && l.key !== undefined && !legend.some((e) => e.key === l.key)) {
          legend.push({ key: l.key, color: l.color, shape: l.type === 'line' ? 'line' : l.type === 'marks' ? 'mark' : 'fill', mark: l.type === 'marks' ? l.mark : undefined, dash: l.type === 'line' ? l.dash : undefined })
        }
      }
      // the legend follows the order of the colour domain, as on screen
      const order = (cscale?.domain ?? []).map(String)
      legend.sort((a, b) => (order.indexOf(a.key) + 1 || 1e9) - (order.indexOf(b.key) + 1 || 1e9))
    }
    let colorbar: PlotModel['colorbar']
    if (cscale && continuousColor(spec) && layers.some((l) => l.type === 'cells')) {
      const d = (cscale.domain as number[]).map(Number)
      const diverging = String(colorOpt.type ?? cscale.type).includes('diverging') || (Math.min(...d) < 0 && Math.max(...d) > 0)
      // a diverging map keeps the screen's direction: reversed when the panel draws its maximum in the cool colour
      const top = cssToHex(String((cscale.fn as ((v: number) => unknown) | undefined)?.(Math.max(...d)) ?? '')) ?? '#ff0000'
      const reverse = diverging && parseInt(top.slice(5, 7), 16) > parseInt(top.slice(1, 3), 16)
      colorbar = { min: Math.min(...d), max: Math.max(...d), label: String(colorOpt.label ?? ''), diverging, reverse }
    }
    return {
      x: whole(X, layers, 0),
      y: whole(Y, layers, 1),
      title: typeof o.title === 'string' ? o.title : '',
      layers,
      grid: { x: !!(o.grid || o.x?.grid), y: !!(o.grid || o.y?.grid) },
      legend,
      colorbar,
      square: o.aspectRatio === 1,
      facet: fx === undefined ? undefined : String(fx),
    }
  })
}
