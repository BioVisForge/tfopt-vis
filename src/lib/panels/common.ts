/**
 * Shared panel helpers. `fmt`, `histogram`, the time ticks and the canvas threshold are from phoskintime-vis
 * src/lib/panels/common.ts (see NOTICE); the target / TF helpers are TFOpt's.
 */
import type { LoadedBundle } from '../model/bundle'
import type { Table } from '../model/types'
import { str } from '../transforms/table'

export function colUnit(t: Table, col: string): string {
  const u = t.columns[col]?.unit
  return u ? ` (${u})` : ''
}

/** Target mRNAs of a table with an mrna column, in first-appearance order. */
export function targetsOf(t: Table, col = 'mrna'): string[] {
  return [...new Set(str(t, col).filter((x): x is string => !!x))]
}

/** Context-bar options: target mRNAs from edge_weights (first-appearance order, as TFOpt's Observed), TFs from
 * regulator_weights and edge_weights (sorted). */
export async function contextOptions(b: LoadedBundle): Promise<{ targets: string[]; tfs: string[] }> {
  const [ew, rw] = await Promise.all([b.table('edge_weights'), b.table('regulator_weights')])
  const targets = targetsOf(ew)
  const tfs = [...new Set([...str(rw, 'tf'), ...str(ew, 'tf')].filter((x): x is string => !!x))].sort()
  return { targets, tfs }
}

export const fmt = (v: number, d = 3) => (Number.isFinite(v) ? (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(d - 1) : v.toFixed(d)) : 'n/a')

/** Histogram with numpy-style equal-width bins over [min, max] (last bin closed). */
export function histogram(values: number[], bins: number) {
  const v = values.filter(Number.isFinite)
  if (!v.length) return []
  let lo = Math.min(...v), hi = Math.max(...v)
  if (lo === hi) { lo -= 0.5; hi += 0.5 }
  const w = (hi - lo) / bins
  const counts = new Array(bins).fill(0)
  for (const x of v) counts[Math.min(bins - 1, Math.floor((x - lo) / w))]++
  return counts.map((c, i) => ({ x1: lo + i * w, x2: lo + (i + 1) * w, count: c }))
}

/** Explicit ticks for symlog time axes (automatic symlog ticks can come out negative). */
export const TIME_TICKS = [0, 1, 10, 100, 1000]
/** TIME_TICKS continued by decades up to tmax. */
export function symlogTicks(tmax: number): number[] {
  const out = [...TIME_TICKS]
  while (out[out.length - 1] * 10 <= tmax) out.push(out[out.length - 1] * 10)
  return out.filter((t) => t <= Math.max(tmax, 1))
}

/** Marks with more elements than this draw on canvas. */
export const CANVAS_MIN = 1000
/** A brush selection is applied when the pointer pauses this long. */
export const BRUSH_SETTLE_MS = 120

/** Tick labels of a log axis: 1e-10, 1e-5, 1 … */
export const expTick = (d: number) => (d === 0 ? '0' : Math.abs(Math.log10(Math.abs(d)) % 1) < 1e-9 ? d.toExponential(0).replace('e+', 'e') : '')

/** The entry the context bar names (target mRNA or TF), or the first of the list. */
export function current(list: string[], ctx: string | null): string {
  return ctx && list.includes(ctx) ? ctx : (list[0] ?? '')
}

/** Highlight colours shared by the panels: the selected entity and the rest. */
export const SEL = { selected: '#D55E00', other: '#0072B2', muted: '#bbbbbb' } as const

/**
 * Tick formatter with as many significant digits as the axis range needs (so values that differ only in late digits
 * get distinct labels); exponent notation for very small or large magnitudes.
 */
export function fineTick(values: number[]): (d: number) => string {
  const v = values.filter(Number.isFinite)
  const range = v.length ? Math.max(...v) - Math.min(...v) : 0
  const mag = v.length ? Math.max(...v.map(Math.abs)) : 1
  const digits = range > 0 && mag > 0 ? Math.min(15, Math.max(3, 2 + Math.ceil(Math.log10(mag / range)))) : 3
  return (d: number) => {
    if (d === 0) return '0'
    const a = Math.abs(d)
    return a < 1e-3 || a >= 1e5 ? d.toExponential(Math.min(digits, 4) - 1) : String(Number(d.toPrecision(digits)))
  }
}
