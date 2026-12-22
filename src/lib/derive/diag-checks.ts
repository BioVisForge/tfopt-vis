/**
 * Diagnostics recomputed by the viewer: every start's objective split into data term and regulariser
 * (tfopt/local/objfn/minfn.py `objective_`, via the engine), and the reconstruction of Estimated from the model input.
 */
import type { ResimBundle } from '../resim/load'
import type { StartParam } from './starts'
import { Model, objective } from '../resim/engine'
import { withStart } from '../resim/scenario'

export interface StartObjective {
  start: number
  /** Mean loss over targets × RNA times, recomputed. */
  data: number
  /** s·(λ1·Σ|β| + λ2·Σβ²) (loss 5), s·λ1·Σβ² (loss 6), else 0; NaN when the scale s is not known. */
  regularization: number
  total: number
  /** multistart.objective (null when missing). */
  bundle: number | null
  /** |total − multistart.objective| (null when either is missing). */
  absDiff: number | null
  selected: boolean
}

/** Observed values target-major in the order of `targets` (NaN = missing), as minfn flattens them. */
export function flatTargets(m: Map<string, Float64Array>, targets: string[], n: number): Float64Array {
  return Float64Array.from(targets.flatMap((t) => Array.from(m.get(t) ?? new Float64Array(n).fill(NaN))))
}

/**
 * The objective of every start listed in `starts` from its parameters in multistart_parameters, with the run's loss
 * type; predictions and observations flattened target-major in the order of the model input's targets.
 */
export function startObjectives(r: ResimBundle, params: StartParam[], starts: { start: number; objective: number | null; selected: boolean }[]): StartObjective[] {
  const obs = flatTargets(r.observed, r.input.targets, r.input.time.length)
  return starts.map((s) => {
    let o = { data: NaN, regularization: NaN, total: NaN }
    try {
      const m = new Model(withStart(r.input, params, s.start))
      const pred = Float64Array.from(m.targets.flatMap((t) => Array.from(t.prediction)))
      o = objective(obs, pred, m.input.betas.map((x) => x.beta), r.lossType, r.penalty.scale)
    } catch {
      // a start without parameters keeps NaN (shown as missing)
    }
    const fin = (x: number) => (Number.isFinite(x) ? x : null)
    const total = fin(o.total)
    return {
      start: s.start, data: o.data, regularization: o.regularization, total: o.total, bundle: s.objective, selected: s.selected,
      absDiff: total !== null && s.objective !== null ? Math.abs(total - s.objective) : null,
    }
  })
}

export interface ViewerReconstruction {
  mrna: string
  /** max |engine prediction − bundle estimated| over the times where both are finite (null: no such time). */
  maxAbsError: number | null
  /** Times where exactly one of the two is missing. */
  nullMismatch: number
}

/** The engine's Estimated (transform(Σ c), `Model.estimated()`) against tables/estimated, per target. */
export function viewerReconstruction(r: ResimBundle): ViewerReconstruction[] {
  const ti = new Map(r.input.time.map((t, i) => [t, i]))
  const by = new Map<string, { max: number | null; mism: number }>()
  for (const row of r.model.estimated()) {
    const e = r.estimated.get(row.mrna)
    const i = ti.get(row.time)
    const b = e && i !== undefined ? e[i] : NaN
    const acc = by.get(row.mrna) ?? by.set(row.mrna, { max: null, mism: 0 }).get(row.mrna)!
    const fa = Number.isFinite(row.value), fb = Number.isFinite(b)
    if (fa && fb) acc.max = Math.max(acc.max ?? 0, Math.abs(row.value - b))
    else if (fa !== fb) acc.mism++
  }
  return [...by].map(([mrna, a]) => ({ mrna, maxAbsError: a.max, nullMismatch: a.mism }))
}
