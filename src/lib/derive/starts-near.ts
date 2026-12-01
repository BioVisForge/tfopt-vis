/** Near-best starts (ms-spread, ms-beta-split): accepted starts whose objective is within δ of the best accepted one. */
import type { StartParam, StartRow } from './starts'

/** Relative tolerances offered for δ. */
export const NEAR_TOLERANCES = [1e-9, 1e-6, 1e-3, 1e-2, 0.1, 1]

export interface NearBest {
  /** Best accepted objective (NaN when no start is accepted). */
  best: number
  /** Starts with objective ≤ best + rel · max(|best|, 1e-12). */
  starts: Set<number>
}

export function nearBest(rows: StartRow[], rel: number): NearBest {
  const acc = rows.filter((r) => r.accepted && r.objective !== null)
  const best = acc.length ? Math.min(...acc.map((r) => r.objective!)) : NaN
  const lim = best + rel * Math.max(Math.abs(best), 1e-12)
  return { best, starts: new Set(acc.filter((r) => r.objective! <= lim).map((r) => r.start)) }
}

export interface ParamSpread {
  label: string
  parameter: 'alpha' | 'beta'
  mrna: string | null
  tf: string
  component: string | null
  /** Values in the near-best starts. */
  values: number[]
  /** Value in the selected start (null when it has none). */
  selected: number | null
  min: number | null
  max: number | null
  /** max − min over the near-best starts; null with no near-best value. */
  spread: number | null
}

/** Range of every α / β over a set of starts, largest spread first (ties in parameter order). */
export function paramSpread(params: StartParam[], starts: Set<number>, selectedStart: number | null): ParamSpread[] {
  const by = new Map<string, ParamSpread & { index: number }>()
  for (const p of params) {
    let e = by.get(p.label)
    if (!e) by.set(p.label, (e = { label: p.label, parameter: p.parameter, mrna: p.mrna, tf: p.tf, component: p.component, values: [], selected: null, min: null, max: null, spread: null, index: p.index }))
    if (starts.has(p.start) && Number.isFinite(p.value)) e.values.push(p.value)
    if (p.start === selectedStart && Number.isFinite(p.value)) e.selected = p.value
  }
  return [...by.values()]
    .map((e) => {
      const has = e.values.length > 0
      const min = has ? Math.min(...e.values) : null, max = has ? Math.max(...e.values) : null
      return { ...e, min, max, spread: has ? max! - min! : null }
    })
    .sort((a, b) => (b.spread ?? -1) - (a.spread ?? -1) || a.index - b.index)
    .map((e): ParamSpread => ({ label: e.label, parameter: e.parameter, mrna: e.mrna, tf: e.tf, component: e.component, values: e.values, selected: e.selected, min: e.min, max: e.max, spread: e.spread }))
}
