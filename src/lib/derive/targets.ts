/**
 * Target mRNA series: observed, estimated and residual (TFOpt's Residuals sheet: observed − estimated) joined per
 * (target, time). Nulls stay null: a missing observation gives a null residual, never 0.
 * Adapted from kinopt-vis src/lib/derive/sites.ts (site → target mRNA; see NOTICE).
 */
import type { Table } from '../model/types'
import { num, str } from '../transforms/table'
import { npMean, npSum } from '../resim/numpy'

export interface TargetPoint {
  /** The target mRNA (input3 GeneID). */
  key: string
  time: number
  obs: number | null
  est: number | null
  resid: number | null
}

const val = (x: number) => (Number.isFinite(x) ? x : null)

/** Joined points in Observed order (targets in first appearance, times ascending). */
export function targetPoints(observed: Table, estimated: Table, residuals?: Table): TargetPoint[] {
  const read = (t: Table) => {
    const M = str(t, 'mrna'), T = num(t, 'time'), V = num(t, 'value')
    const m = new Map<string, number | null>()
    for (let i = 0; i < t.rows; i++) m.set(`${M[i]}@${T[i]}`, val(V[i]))
    return m
  }
  const est = read(estimated)
  const res = residuals ? read(residuals) : null
  const order = new Map<string, number>()
  const out: TargetPoint[] = []
  const seen = new Set<string>()
  const add = (t: Table, observedRows: boolean) => {
    const M = str(t, 'mrna'), T = num(t, 'time'), V = num(t, 'value')
    for (let i = 0; i < t.rows; i++) {
      const key = M[i]!
      const id = `${key}@${T[i]}`
      if (seen.has(id)) continue
      seen.add(id)
      if (!order.has(key)) order.set(key, order.size)
      const obs = observedRows ? val(V[i]) : null
      const e = observedRows ? (est.has(id) ? est.get(id)! : null) : val(V[i])
      const r = res?.has(id) ? res.get(id)! : obs !== null && e !== null ? obs - e : null
      out.push({ key, time: T[i], obs, est: e, resid: obs === null || e === null ? null : r })
    }
  }
  add(observed, true)
  // estimated points without an observed row are kept (they are part of the fit's output)
  add(estimated, false)
  return out.sort((a, b) => order.get(a.key)! - order.get(b.key)! || a.time - b.time)
}

export interface TargetFit {
  key: string
  n: number
  sse: number
  rmse: number
  mae: number
  /** 1 − SS_res / SS_tot about the target's own mean; null if SS_tot = 0. TFOpt reports R² pooled only. */
  r2: number | null
  /** Σ (observed − estimated) over time. */
  residSum: number
}

export function targetFits(points: TargetPoint[]): TargetFit[] {
  const by = new Map<string, TargetPoint[]>()
  for (const p of points) if (p.resid !== null) (by.get(p.key) ?? by.set(p.key, []).get(p.key)!).push(p)
  return [...by.entries()].map(([key, ps]) => {
    const n = ps.length
    const obs = Float64Array.from(ps, (p) => p.obs!)
    const r = Float64Array.from(ps, (p) => p.resid!)
    const m = npMean(obs)
    const sse = npSum(r.map((x) => x * x))
    const sst = npSum(obs.map((x) => (x - m) ** 2))
    return { key, n, sse, rmse: Math.sqrt(sse / n), mae: npMean(r.map(Math.abs)), r2: sst > 0 ? 1 - sse / sst : null, residSum: npSum(r) }
  })
}

/** Per time point across targets: bias (mean residual), variance (ddof 0, as numpy), mean |residual|. */
export function residualsByTime(points: TargetPoint[]): { time: number; n: number; bias: number; variance: number; mae: number }[] {
  const by = new Map<number, number[]>()
  for (const p of points) if (p.resid !== null) (by.get(p.time) ?? by.set(p.time, []).get(p.time)!).push(p.resid)
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, r]) => {
      const n = r.length
      const bias = r.reduce((s, x) => s + x, 0) / n
      return { time, n, bias, variance: r.reduce((s, x) => s + (x - bias) ** 2, 0) / n, mae: r.reduce((s, x) => s + Math.abs(x), 0) / n }
    })
}

const cache = new WeakMap<object, Promise<TargetPoint[]>>()
/** Target points of a bundle, computed once per bundle. */
export function loadTargetPoints(b: { table(n: string): Promise<Table>; hasTable(n: string): boolean }): Promise<TargetPoint[]> {
  let p = cache.get(b)
  if (!p) {
    p = Promise.all([b.table('observed'), b.table('estimated'), b.hasTable('residuals') ? b.table('residuals') : Promise.resolve(undefined)]).then(([o, e, r]) => targetPoints(o, e, r))
    cache.set(b, p)
  }
  return p
}

/** The target the context bar names, or the first target with points. */
export function currentTarget(points: TargetPoint[], key: string | null): string {
  if (key && points.some((p) => p.key === key)) return key
  return points[0]?.key ?? ''
}
