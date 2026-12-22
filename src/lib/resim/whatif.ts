/**
 * What-if summary: the baseline model (the bundle's weights) against a scenario (edits, transform), per target and
 * pooled. Every number comes from the engine (src/lib/resim/engine.ts), parity-tested against TFOpt's own functions on
 * the same edits (tests/parity/whatif.test.ts). Adapted from kinopt-vis src/lib/resim/whatif.ts (see NOTICE).
 */
import { Model, fitMetrics, objective } from './engine'
import { npMax } from './numpy'
import { applyEdits, type Edit } from './scenario'
import type { ResimBundle } from './load'
import type { StartParam } from '../derive/starts'

export interface TargetChange {
  mrna: string
  baselineAuc: number
  modifiedAuc: number
  /** AUC(baseline − scenario) over minutes: TFOpt's knockout sign, positive = the scenario lowers the target. */
  deltaAuc: number
  /** max baseline − max scenario. */
  deltaPeak: number
  dominantBefore: string | null
  dominantAfter: string | null
  sumAlpha: number
}

export interface Fit {
  sse: number
  rmse: number
  /** Pooled R² over targets × time (TFOpt's R^2, sklearn r2_score). */
  r2: number
  /** The run's objective (its loss type) split into data term and β regulariser. */
  objective: { data: number; regularization: number; total: number }
}

export interface WhatIfResult {
  time: number[]
  baseline: Model
  modified: Model
  transform: string
  targets: TargetChange[]
  curves: Map<string, { baseline: Float64Array; modified: Float64Array }>
  betaSums: { tf: string; sum: number }[]
  violations: string[]
  fit: { baseline: Fit; modified: Fit } | null
}

function fitOf(m: Model, r: ResimBundle): Fit | null {
  const obs = Float64Array.from(m.targets.flatMap((t) => Array.from(r.observed.get(t.mrna) ?? new Float64Array(m.n).fill(NaN))))
  const pred = Float64Array.from(m.targets.flatMap((t) => Array.from(t.prediction)))
  if (obs.some((v) => !Number.isFinite(v)) || pred.some((v) => !Number.isFinite(v))) return null
  const f = fitMetrics(obs, pred)
  return { sse: f.SSE, rmse: f.RMSE, r2: f.R2, objective: objective(obs, pred, m.input.betas.map((b) => b.beta), r.lossType, r.penalty.scale) }
}

export function runWhatIf(r: ResimBundle, edits: Edit[], params: StartParam[] = []): WhatIfResult {
  const baseline = r.model
  const modified = new Model(applyEdits(r.input, edits, params))
  const domB = new Map(baseline.dominance().map((d) => [d.mrna, d.dominant_overall]))
  const domM = new Map(modified.dominance().map((d) => [d.mrna, d.dominant_overall]))
  const curves = new Map<string, { baseline: Float64Array; modified: Float64Array }>()
  const targets = baseline.targets.map((tb, i) => {
    const tm = modified.targets[i]
    curves.set(tb.mrna, { baseline: tb.prediction, modified: tm.prediction })
    return {
      mrna: tb.mrna, baselineAuc: baseline.auc(tb.prediction), modifiedAuc: modified.auc(tm.prediction),
      deltaAuc: baseline.auc(tb.prediction.map((v, k) => v - tm.prediction[k])), deltaPeak: npMax(tb.prediction) - npMax(tm.prediction),
      dominantBefore: domB.get(tb.mrna) ?? null, dominantAfter: domM.get(tm.mrna) ?? null,
      sumAlpha: Array.from(tm.alpha).reduce((s, a) => s + a, 0),
    }
  })
  const violations: string[] = []
  const sums = new Map<string, number>()
  for (const b of modified.input.betas) sums.set(b.tf, (sums.get(b.tf) ?? 0) + b.beta)
  const betaSums = [...sums.entries()].map(([tf, sum]) => ({ tf, sum }))
  for (const b of modified.input.betas)
    if (b.beta < r.bounds.lower - 1e-12 || b.beta > r.bounds.upper + 1e-12)
      violations.push(`β ${b.tf} ${b.component ?? '(TF-level)'} = ${b.beta.toPrecision(4)} outside [${r.bounds.lower}, ${r.bounds.upper}]`)
  for (const e of modified.input.edges) if (e.alpha < -1e-12 || e.alpha > 1 + 1e-12) violations.push(`α ${e.mrna} ← ${e.tf} = ${e.alpha.toPrecision(4)} outside [0, 1]`)
  for (const t of targets) if (Math.abs(t.sumAlpha - 1) > 1e-9) violations.push(`Σα of ${t.mrna} = ${t.sumAlpha.toPrecision(6)} (≠ 1)`)
  for (const b of betaSums) if (Math.abs(b.sum - 1) > 1e-9) violations.push(`Σβ of ${b.tf} = ${b.sum.toPrecision(6)} (≠ 1)`)
  const fb = fitOf(baseline, r), fm = fitOf(modified, r)
  return { time: r.input.time, baseline, modified, transform: modified.input.transform, targets, curves, betaSums, violations, fit: fb && fm ? { baseline: fb, modified: fm } : null }
}

/** Scenario ↔ URL: base64url of JSON (shareable what-if links). */
export function encodeScenario(edits: Edit[]): string {
  const b = btoa(unescape(encodeURIComponent(JSON.stringify({ edits }))))
  return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decodeScenario(x: string): Edit[] | null {
  try {
    const s = JSON.parse(decodeURIComponent(escape(atob(x.replace(/-/g, '+').replace(/_/g, '/')))))
    return Array.isArray(s.edits) ? s.edits : null
  } catch {
    return null
  }
}
