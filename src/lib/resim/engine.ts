/**
 * The TFOpt model, recomputed in the browser from a bundle's resim/ files and weights. A port of TFOpt's own
 * code, so that unchanged weights reproduce the bundle's tables and changed weights give what TFOpt would compute:
 *
 *   A_i(t)   = β_i0 · X_i(t) + Σ_s β_is · S_is(t)     TF activity (tfopt/bundle/build.py `_signal_tables`,
 *                                                       tfopt/fitanalysis/regulatory.py `analyze`). X_i is the TF-level
 *                                                       series (input1 protein row, else input3 mRNA: the Beta sheet's
 *                                                       Source column), S_is the TF's own input1 sites, all taken at the
 *                                                       RNA times (resim/tf_series). A component without a series
 *                                                       (source null) is allowed only with β = 0; otherwise A_i is null.
 *   c_ji(t)  = α_ji · A_i(t)                          contribution of TF i to target j; 0 when α = 0, null when A_i is.
 *   y_j(t)   = transform(Σ_i c_ji(t))                 prediction; transform ∈ {clip, none, softplus} (model.json).
 *
 * Analyses as `analyze` (fixed parameters, no refitting): AUC = trapezoid over actual minutes; windows by index
 * (3 early, 3 late, the rest middle); dominance by integrated |contribution|; knockout = transform(Σ of the other
 * rows) (α not renormalised unless asked), ΔAUC = AUC(baseline − knockout). Sums follow NumPy's order (numpy.ts).
 */
import { isFiniteAll, npMax, npMean, npMin, npSum, sumRows, trapezoid } from './numpy'

export type Transform = 'none' | 'clip' | 'softplus'
export const TRANSFORMS: Transform[] = ['clip', 'none', 'softplus']

export interface Edge {
  mrna: string
  tf: string
  alpha: number
}
export interface Beta {
  tf: string
  /** null for the TF-level term. */
  component: string | null
  beta: number
}
export interface ModelInput {
  /** RNA time points in minutes, ascending. */
  time: number[]
  /** Targets in Observed order (the order of TFOpt's tables). */
  targets: string[]
  /** α rows in edge_weights order. */
  edges: Edge[]
  /** β rows in regulator_weights order (per TF: TF-level term, then its sites). */
  betas: Beta[]
  /** Series of each component that has one: key seriesKey(tf, component) → values on `time` (NaN = missing value). */
  series: Map<string, Float64Array>
  transform: Transform
}

export const seriesKey = (tf: string, component: string | null) => `${tf}\u0000${component ?? ''}`

/** The prediction transform, as tfopt.fitanalysis.regulatory._transform (NumPy). */
export function applyTransform(x: Float64Array, t: Transform): Float64Array {
  if (t === 'none') return Float64Array.from(x)
  // np.maximum propagates NaN
  if (t === 'clip') return x.map((v) => (Number.isNaN(v) ? NaN : Math.max(v, 0)))
  // np.logaddexp(0, x) = max(0, x) + log1p(exp(-|x|))
  return x.map((v) => (Number.isNaN(v) ? NaN : Math.max(0, v) + Math.log1p(Math.exp(-Math.abs(v)))))
}

/** Index windows on the RNA grid (regulatory.windows). */
export function windows(n: number, nEarly = 3, nLate = 3): Record<'early' | 'middle' | 'late', number[]> {
  const earlyEnd = Math.min(nEarly, n)
  const lateStart = Math.max(earlyEnd, n - nLate)
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)
  return { early: range(0, earlyEnd), middle: range(earlyEnd, lateStart), late: range(lateStart, n) }
}
export const WINDOWS = ['early', 'middle', 'late'] as const
export type Window = (typeof WINDOWS)[number]

const nanArr = (n: number) => new Float64Array(n).fill(NaN)
const take = (y: ArrayLike<number>, idx: number[]) => Float64Array.from(idx, (i) => y[i])

export interface TfComponent {
  component: string | null
  beta: number
  /** The component has a series (source not null in resim/tf_series). */
  hasSignal: boolean
  /** β ≠ 0 and no series: the activity cannot be computed. */
  requiredMissing: boolean
  /** β · series (0 if β = 0 and no series; NaN if required and missing). */
  term: Float64Array
}

export interface TfState {
  tf: string
  components: TfComponent[]
  complete: boolean
  /** A_i(t); NaN when not complete. */
  activity: Float64Array
}

export interface TargetState {
  mrna: string
  tfs: string[]
  alpha: Float64Array
  /** Every TF with α ≠ 0 has an activity (and the target has TFs). */
  complete: boolean
  /** Rows c_ji(t) per TF (0 for α = 0 without activity, NaN when missing). */
  contributions: Float64Array[]
  /** Σ_i c_ji(t) before the transform (NaN where any row is NaN). */
  raw: Float64Array
  /** transform(raw) when complete, else NaN (analyze's `predicted`). */
  prediction: Float64Array
}

export class Model {
  readonly time: Float64Array
  readonly n: number
  readonly tfs = new Map<string, TfState>()
  readonly targets: TargetState[] = []
  readonly win: Record<Window, number[]>

  constructor(readonly input: ModelInput) {
    this.time = Float64Array.from(input.time)
    this.n = input.time.length
    this.win = windows(this.n)
    const n = this.n
    const byTf = new Map<string, Beta[]>()
    for (const b of input.betas) (byTf.get(b.tf) ?? byTf.set(b.tf, []).get(b.tf)!).push(b)
    for (const [tf, rows] of byTf) {
      const components: TfComponent[] = rows.map((r) => {
        const y = input.series.get(seriesKey(tf, r.component))
        const hasSignal = !!y
        const requiredMissing = !hasSignal && r.beta !== 0
        const term = hasSignal ? y.map((v) => r.beta * v) : requiredMissing ? nanArr(n) : new Float64Array(n)
        return { component: r.component, beta: r.beta, hasSignal, requiredMissing, term }
      })
      const complete = components.every((c) => !c.requiredMissing)
      // build.py: total = 0; total = total + β·values for each component with a series (in β order)
      let activity = new Float64Array(n)
      if (complete) {
        for (const c of components) if (c.hasSignal) activity = activity.map((v, i) => v + c.term[i])
      } else activity = nanArr(n)
      this.tfs.set(tf, { tf, components, complete, activity })
    }
    const edgesBy = new Map<string, Edge[]>()
    for (const e of input.edges) (edgesBy.get(e.mrna) ?? edgesBy.set(e.mrna, []).get(e.mrna)!).push(e)
    for (const mrna of input.targets) {
      const es = edgesBy.get(mrna) ?? []
      const tfs = es.map((e) => e.tf)
      const alpha = Float64Array.from(es, (e) => e.alpha)
      const act = (tf: string) => this.tfs.get(tf)
      const complete = tfs.length > 0 && tfs.every((tf, k) => (act(tf)?.complete ?? false) || alpha[k] === 0)
      const contributions = tfs.map((tf, k) => {
        const a = act(tf)
        if (a?.complete) return a.activity.map((v) => alpha[k] * v)
        return alpha[k] === 0 ? new Float64Array(n) : nanArr(n)
      })
      const raw = sumRows(contributions, n)
      const prediction = complete ? applyTransform(raw, input.transform) : nanArr(n)
      this.targets.push({ mrna, tfs, alpha, complete, contributions, raw, prediction })
    }
  }

  auc(y: ArrayLike<number>, idx?: number[]): number {
    return idx ? trapezoid(take(y, idx), take(this.time, idx)) : trapezoid(y, this.time)
  }

  // ------------------------------------------------------------------------------------- bundle tables

  /** tables/tf_activity (TFs in β order). */
  tfActivity(): { tf: string; time: number; activity: number }[] {
    const out: { tf: string; time: number; activity: number }[] = []
    for (const s of this.tfs.values()) for (let i = 0; i < this.n; i++) out.push({ tf: s.tf, time: this.time[i], activity: s.activity[i] })
    return out
  }

  /** tables/contributions (build.py: α = 0 → 0; no activity → null). */
  contributions(): { mrna: string; tf: string; time: number; contribution: number }[] {
    const out: { mrna: string; tf: string; time: number; contribution: number }[] = []
    for (const t of this.targets)
      t.tfs.forEach((tf, k) => {
        for (let i = 0; i < this.n; i++) out.push({ mrna: t.mrna, tf, time: this.time[i], contribution: t.contributions[k][i] })
      })
    return out
  }

  /**
   * The prediction as build.py's reconstruction computes it: transform(Σ c) for every target with TFs; rows in the
   * order of tables/estimated (the workbook sheet melted: time-major).
   */
  estimated(): { mrna: string; time: number; value: number }[] {
    const ys = this.targets.map((t) => (t.tfs.length ? applyTransform(t.raw, this.input.transform) : nanArr(this.n)))
    const out: { mrna: string; time: number; value: number }[] = []
    for (let i = 0; i < this.n; i++) this.targets.forEach((t, k) => out.push({ mrna: t.mrna, time: this.time[i], value: ys[k][i] }))
    return out
  }

  /** tables/prediction_check: smallest summed prediction before the transform, negative time points. */
  predictionCheck(): { mrna: string; min_prediction: number; negative_points: number; negative: boolean }[] {
    return this.targets.map((t) => {
      const neg = Array.from(t.raw).filter((v) => v < 0).length
      return { mrna: t.mrna, min_prediction: npMin(t.raw), negative_points: neg, negative: neg > 0 }
    })
  }

  // ------------------------------------------------------------------------------------- analyze tables

  /** regulatory_effect_summary (per TF in β order). */
  effectSummary() {
    return [...this.tfs.values()].map((s) => {
      const protein = s.components.filter((c) => c.component === null)
      const sites = s.components.filter((c) => c.component !== null)
      const siteSum = sites.length ? sumRows(sites.map((c) => c.term), this.n) : null
      return {
        tf: s.tf, complete: s.complete, n_phosphosites: sites.length, n_missing_signals: s.components.filter((c) => c.requiredMissing).length,
        protein_signed_auc: protein.length ? this.auc(protein[0].term) : NaN,
        phosphosite_signed_auc: siteSum ? this.auc(siteSum) : 0,
        effective_signed_auc: s.complete ? this.auc(s.activity) : NaN,
        effective_absolute_auc: s.complete ? this.auc(s.activity.map(Math.abs)) : NaN,
        effective_peak_abs: s.complete ? npMax(s.activity.map(Math.abs)) : NaN,
      }
    })
  }

  /** protein_phosphosite_components; `source` from resim/tf_series (null → "unavailable", as analyze). */
  components(sourceOf: (tf: string, component: string | null) => string | null) {
    const out: { tf: string; psite: string | null; component: string; beta: number; has_signal: boolean; required_missing: boolean; source: string; signed_auc: number; absolute_auc: number }[] = []
    for (const s of this.tfs.values())
      for (const c of s.components) {
        const finite = isFiniteAll(c.term)
        out.push({
          tf: s.tf, psite: c.component, component: c.component === null ? 'protein' : 'phosphosite', beta: c.beta, has_signal: c.hasSignal,
          required_missing: c.requiredMissing, source: sourceOf(s.tf, c.component) ?? 'unavailable',
          signed_auc: finite ? this.auc(c.term) : NaN, absolute_auc: finite ? this.auc(c.term.map(Math.abs)) : NaN,
        })
      }
    return out
  }

  /** beta_bound_pressure (bound_tol 1e-6 as network_readout). */
  betaBoundPressure(lower: number, upper: number, tol = 1e-6) {
    const out: { tf: string; psite: string | null; beta: number; at_bound: boolean; outside_bounds: boolean }[] = []
    for (const s of this.tfs.values())
      for (const c of s.components)
        out.push({
          tf: s.tf, psite: c.component, beta: c.beta,
          at_bound: Math.abs(c.beta - lower) <= tol || Math.abs(c.beta - upper) <= tol,
          outside_bounds: c.beta < lower - tol || c.beta > upper + tol,
        })
    return out
  }

  /** Dominance scores of a target's TFs over a set of time indices (analyze). */
  private scores(t: TargetState, idx: number[]): Float64Array {
    if (!t.complete || !idx.length) return nanArr(t.tfs.length)
    return Float64Array.from(t.contributions, (c) => (idx.length > 1 ? this.auc(c.map(Math.abs), idx) : Math.abs(c[idx[0]])))
  }

  /** target_dominant_regulators (with the reconstruction error against `estimated`, the workbook's values). */
  dominance(estimated?: Map<string, Float64Array>) {
    const all = Array.from({ length: this.n }, (_, i) => i)
    return this.targets.map((t) => {
      const est = estimated?.get(t.mrna)
      const row: Record<string, unknown> = {
        mrna: t.mrna, complete: t.complete, n_regulators: t.tfs.length,
        reconstruction_max_error: t.complete && est && isFiniteAll(est) ? npMax(t.prediction.map((v, i) => Math.abs(v - est[i]))) : NaN,
      }
      for (const [label, idx] of [['overall', all], ...WINDOWS.map((w) => [w, this.win[w]] as const)] as [string, number[]][]) {
        const s = this.scores(t, idx)
        const total = npSum(s)
        if (t.complete && idx.length && total > 0) {
          let k = 0
          for (let j = 1; j < s.length; j++) if (s[j] > s[k]) k = j
          row[`dominant_${label}`] = t.tfs[k]
          row[`dominant_${label}_share`] = s[k] / total
        } else {
          row[`dominant_${label}`] = null
          row[`dominant_${label}_share`] = NaN
        }
      }
      return row as {
        mrna: string; complete: boolean; n_regulators: number; reconstruction_max_error: number
        dominant_overall: string | null; dominant_overall_share: number; dominant_early: string | null; dominant_early_share: number
        dominant_middle: string | null; dominant_middle_share: number; dominant_late: string | null; dominant_late_share: number
      }
    })
  }

  /** edge_contributions (per target, its TFs in edge order). */
  edgeContributions() {
    const out: Record<string, unknown>[] = []
    for (const t of this.targets)
      t.tfs.forEach((tf, k) => {
        const c = t.contributions[k]
        const known = isFiniteAll(c)
        const row: Record<string, unknown> = {
          mrna: t.mrna, tf, alpha: t.alpha[k], complete: known,
          signed_auc: known ? this.auc(c) : NaN, absolute_auc: known ? this.auc(c.map(Math.abs)) : NaN,
          activating_auc: known ? this.auc(c.map((v) => Math.max(v, 0))) : NaN, suppressing_auc: known ? this.auc(c.map((v) => Math.min(v, 0))) : NaN,
        }
        for (const w of WINDOWS) {
          const idx = this.win[w]
          row[`absolute_auc_${w}`] = known && idx.length ? this.auc(c.map(Math.abs), idx) : NaN
          row[`signed_auc_${w}`] = known && idx.length ? this.auc(c, idx) : NaN
        }
        out.push(row)
      })
    return out as unknown as EdgeContribution[]
  }

  /** The prediction of a target without TF k (regulatory.remove_regulator). */
  removeRegulator(t: TargetState, k: number, renormalize = false): Float64Array {
    const rest = t.contributions.filter((_, j) => j !== k)
    let remaining = sumRows(rest, this.n)
    if (renormalize) {
      const mass = npSum(t.alpha.filter((_, j) => j !== k))
      remaining = mass > 0 ? remaining.map((v) => v / mass) : new Float64Array(this.n)
    }
    return applyTransform(remaining, this.input.transform)
  }

  /** knockout_effects: every (target, TF) removal. */
  knockouts(renormalize = false): KnockoutRow[] {
    const out: KnockoutRow[] = []
    for (const t of this.targets) {
      t.tfs.forEach((tf, k) => {
        const ko = t.complete ? this.removeRegulator(t, k, renormalize) : nanArr(this.n)
        const p = t.prediction
        const diff = p.map((v, i) => v - ko[i])
        out.push({
          mrna: t.mrna, tf, complete: t.complete, renormalize_alpha: renormalize,
          baseline_auc: this.auc(p), knockout_auc: this.auc(ko), delta_auc: this.auc(diff),
          delta_peak: npMax(p) - npMax(ko), peak_effect: npMax(diff.map(Math.abs)),
        })
      })
    }
    return out
  }

  /** regulatory_load (sorted by total load, descending, nulls last; pandas' sort keeps ties in order). */
  regulatoryLoad(edges: EdgeContribution[], bounds: { lower: number; upper: number }, tol = 1e-6) {
    const order = [...new Set([...this.input.betas.map((b) => b.tf), ...this.input.edges.map((e) => e.tf)])]
    const bp = this.betaBoundPressure(bounds.lower, bounds.upper, tol)
    const rows = order.map((tf) => {
      const routed = edges.filter((e) => e.tf === tf)
      const known = routed.filter((e) => e.complete)
      const complete = routed.every((e) => e.complete)
      const beta = bp.filter((b) => b.tf === tf)
      const sum = (xs: number[]) => npSum(Float64Array.from(xs))
      const row: Record<string, unknown> = {
        tf, n_targets: routed.filter((e) => e.alpha > 0).length, n_complete_edges: known.length, complete,
        total_load_auc_abs: complete ? sum(routed.map((e) => e.absolute_auc)) : NaN,
        known_load_auc_abs: sum(known.map((e) => e.absolute_auc)),
        activating_auc: complete ? sum(routed.map((e) => e.activating_auc)) : NaN,
        suppressing_auc: complete ? sum(routed.map((e) => e.suppressing_auc)) : NaN,
        frac_beta_at_bound: beta.length ? beta.filter((b) => b.at_bound).length / beta.length : NaN,
      }
      for (const w of WINDOWS) {
        // pandas .sum(min_count=1) skips NaN; NaN when nothing is left
        const v = routed.map((e) => e[`absolute_auc_${w}`]).filter((x) => !Number.isNaN(x))
        row[`absolute_auc_${w}`] = complete && routed.length && v.length ? sum(v) : NaN
      }
      return row
    })
    const key = (r: Record<string, unknown>) => r.total_load_auc_abs as number
    return rows
      .map((r, i) => ({ r, i }))
      .sort((a, b) => {
        const x = key(a.r), y = key(b.r)
        if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? a.i - b.i : Number.isNaN(x) ? 1 : -1
        return y - x || a.i - b.i
      })
      .map((x) => x.r)
  }

  /** alpha_summary. */
  alphaSummary() {
    return this.targets.map((t) => ({
      mrna: t.mrna, n_regulators: t.tfs.length, alpha_sum: npSum(t.alpha),
      n_zero_alpha: Array.from(t.alpha).filter((a) => a === 0).length, alpha_max: t.alpha.length ? npMax(t.alpha) : NaN,
    }))
  }
}

export interface EdgeContribution {
  mrna: string; tf: string; alpha: number; complete: boolean
  signed_auc: number; absolute_auc: number; activating_auc: number; suppressing_auc: number
  absolute_auc_early: number; signed_auc_early: number; absolute_auc_middle: number; signed_auc_middle: number
  absolute_auc_late: number; signed_auc_late: number
}
export interface KnockoutRow {
  mrna: string; tf: string; complete: boolean; renormalize_alpha: boolean
  baseline_auc: number; knockout_auc: number; delta_auc: number; delta_peak: number; peak_effect: number
}

// ------------------------------------------------------------------------------------------- fit metrics

/** fit_quality per target from observed and estimated (analyze): MSE, RMSE, MAE (complete curves only), AUCs. */
export function fitQuality(time: Float64Array, obs: Map<string, Float64Array>, est: Map<string, Float64Array>, targets: string[]) {
  return targets.map((m) => {
    const o = obs.get(m)!, e = est.get(m)!
    const finite = isFiniteAll(o) && isFiniteAll(e)
    const r = o.map((v, i) => v - e[i])
    const mse = finite ? npMean(r.map((v) => v * v)) : NaN
    return {
      mrna: m, complete_fit_curve: finite, mse, rmse: finite ? Math.sqrt(mse) : NaN, mae: finite ? npMean(r.map(Math.abs)) : NaN,
      observed_auc: trapezoid(o, time), estimated_auc: trapezoid(e, time),
    }
  })
}

/**
 * The workbook's fit statistics (tfopt.fitanalysis.metrics.fit_metrics) over the target × time matrix: SSE, MSE,
 * RMSE, MAE, MAPE (|observed| > 1e-8 only) and R² as sklearn.metrics.r2_score of the flattened arrays.
 */
export function fitMetrics(obs: Float64Array, pred: Float64Array) {
  const r = obs.map((v, i) => v - pred[i])
  const sq = r.map((v) => v * v)
  const nz = Array.from(obs.keys()).filter((i) => Math.abs(obs[i]) > 1e-8)
  const mean = npMean(obs)
  // sklearn r2_score: numerator = Σ (y − ŷ)², denominator = Σ (y − ȳ)² (np.sum with weight 1 → pairwise on the column)
  const num = npSum(sq), den = npSum(obs.map((v) => (v - mean) * (v - mean)))
  return {
    SSE: npSum(sq), MSE: npMean(sq), RMSE: Math.sqrt(npMean(sq)), MAE: npMean(r.map(Math.abs)),
    MAPE: nz.length ? npMean(Float64Array.from(nz, (i) => Math.abs(r[i] / obs[i]))) * 100 : NaN,
    R2: den !== 0 ? 1 - num / den : num === 0 ? 1 : 0,
  }
}

/** R² per target (1 − SS_res/SS_tot; null for a constant or incomplete series). Not a TFOpt table: tfopt-vis's own. */
export function r2(o: Float64Array, e: Float64Array): number {
  if (!isFiniteAll(o) || !isFiniteAll(e)) return NaN
  const mean = npMean(o)
  const den = npSum(o.map((v) => (v - mean) ** 2))
  return den > 0 ? 1 - npSum(o.map((v, i) => (v - e[i]) ** 2)) / den : NaN
}

// ------------------------------------------------------------------------------------------- curve similarity

/** Euclidean discrete Fréchet distance (tfopt.fitanalysis.curves.discrete_frechet). */
export function discreteFrechet(a: [number, number][], b: [number, number][]): number {
  let prev = new Float64Array(b.length).fill(Infinity)
  for (let i = 0; i < a.length; i++) {
    const cur = new Float64Array(b.length).fill(Infinity)
    for (let j = 0; j < b.length; j++) {
      const d = Math.hypot(a[i][0] - b[j][0], a[i][1] - b[j][1])
      if (i === 0 && j === 0) cur[j] = d
      else cur[j] = Math.max(d, Math.min(prev[j], j ? prev[j - 1] : Infinity, j ? cur[j - 1] : Infinity))
    }
    prev = cur
  }
  return prev[b.length - 1]
}

/** curve_similarity rows (time normalised to [0, 1]); frechet_rank as pandas rank(method='min'). */
export function curveSimilarity(time: Float64Array, obs: Map<string, Float64Array>, est: Map<string, Float64Array>, targets: string[]) {
  const t0 = time[0], t1 = time[time.length - 1]
  const x = time.length > 1 ? time.map((t) => (t - t0) / (t1 - t0)) : time.map((t) => t - t0)
  const rows = targets.map((m) => {
    const o = obs.get(m)!, e = est.get(m)!
    const valid = isFiniteAll(o) && isFiniteAll(e)
    const pts = (y: Float64Array) => Array.from(x, (v, i) => [v, y[i]] as [number, number])
    return { mrna: m, valid, has_missing_values: !valid, frechet: valid ? discreteFrechet(pts(o), pts(e)) : NaN, frechet_rank: NaN }
  })
  for (const r of rows) if (!Number.isNaN(r.frechet)) r.frechet_rank = 1 + rows.filter((s) => !Number.isNaN(s.frechet) && s.frechet < r.frechet).length
  return rows
}

// ------------------------------------------------------------------------------------------- network

/** network_edges and network_nodes (tfopt.fitanalysis.networks.build_network, contribution mode). */
export function network(edges: EdgeContribution[], knockouts: KnockoutRow[]) {
  const delta = new Map(knockouts.map((k) => [`${k.mrna}\u0000${k.tf}`, k.delta_auc]))
  const nodes = new Map<string, { node: string; kind: string; label: string; degree: number }>()
  const out = edges.map((e) => {
    const effect = e.signed_auc
    const finite = Number.isFinite(effect)
    const sign = finite ? Math.sign(effect) : NaN
    for (const [node, kind, label] of [[`tf::${e.tf}`, 'TF', e.tf], [`target::${e.mrna}`, 'mRNA', e.mrna]]) {
      const x = nodes.get(node) ?? { node, kind, label, degree: 0 }
      x.degree++
      nodes.set(node, x)
    }
    return { tf: e.tf, mrna: e.mrna, alpha: e.alpha, signed_auc: finite ? effect : NaN, delta_auc: delta.get(`${e.mrna}\u0000${e.tf}`) ?? NaN, sign: sign === 0 ? 0 : sign, weight: finite ? Math.abs(effect) : Math.abs(e.alpha) }
  })
  // networkx yields a DiGraph's edges by source node in insertion order (here: the TFs' first appearance)
  const order = [...new Set(out.map((e) => e.tf))]
  const sorted = order.flatMap((tf) => out.filter((e) => e.tf === tf))
  return { edges: sorted, nodes: [...nodes.values()] }
}

// ------------------------------------------------------------------------------------------- objective

/** TFOpt's loss types (tfopt/local/objfn/minfn.py `objective_`), per squared or absolute residual. */
export const LOSS_TYPES: Record<number, string> = {
  0: 'mean squared error', 1: 'mean absolute error', 2: 'pseudo-Huber 2(√(1+r²)−1)', 3: 'Cauchy log(1+r²)', 4: 'arctan(r²)',
  5: 'mean squared error + s·(λ1·Σ|β| + λ2·Σβ²)', 6: 'mean squared error + s·λ1·Σβ²',
}
export const LAM1 = 1e-6
export const LAM2 = 1e-6

/**
 * The objective of a parameter set: mean over targets × time of the loss of the residual, plus the β regulariser of
 * loss types 5 and 6 (λ1 = λ2 = 1e-6) times `scale` (see penalty.ts; null: not known, so `regularization` and `total` are
 * NaN). `data` is the mean term, `regularization` the rest.
 */
export function objective(obs: Float64Array, pred: Float64Array, betas: ArrayLike<number>, lossType: number, scale: number | null) {
  const r = obs.map((v, i) => v - pred[i])
  const terms = r.map((x) => {
    const s = x * x
    switch (lossType) {
      case 1: return Math.abs(x)
      case 2: return 2 * (Math.sqrt(1 + s) - 1)
      case 3: return Math.log1p(s)
      case 4: return Math.atan(s)
      default: return s
    }
  })
  const data = npMean(terms)
  const b = Float64Array.from(betas)
  const dot = npSum(b.map((v) => v * v))
  const penalty = lossType === 5 ? LAM1 * npSum(b.map(Math.abs)) + LAM2 * dot : LAM1 * dot
  const regularization = lossType === 5 || lossType === 6 ? (scale ?? NaN) * penalty : 0
  return { data, regularization, total: data + regularization }
}
