/**
 * Is a TF's β split set by the data or by the L2 term? (ms-beta-split, audit B13.)
 *
 * For a TF i with k ≥ 2 components that have a series, the Gauss–Newton curvature of the data term (the mean over
 * targets × RNA times of the squared residual) with respect to β_i is
 *
 *   H = (2/N) · Σ_j Σ_t (f′(raw_jt) · α_ji)² · x_t x_tᵀ
 *
 * with x_t the TF's component series at time t, j its targets, raw the summed prediction before the transform,
 * f′ = 1 ('none'), 1[raw > 0] ('clip'), sigmoid(raw) ('softplus'), N = targets × RNA times. Σβ = 1 fixes one
 * direction, so H is projected onto the sum-zero subspace and its smallest eigenvalue λ_min is the curvature along the
 * least determined split. The regulariser adds ρ = 2·s·λ2 (loss 5: s·(λ1·Σ|β| + λ2·Σβ²), |β| has no curvature) or 2·s·λ1
 * (loss 6: s·λ1·Σβ²), s the penalty scale (resim/penalty.ts), in every direction, 0 otherwise. For 'none' H is the exact Hessian of the data term; for clip /
 * softplus it drops the f″ term (the Gauss–Newton approximation), which vanishes at a perfect fit.
 */
import { Model, LAM1, LAM2, seriesKey } from '../resim/engine'
import { jacobiEigen, project, sumZeroBasis } from './starts-eigen'

export interface BetaSplit {
  tf: string
  /** Components with a series (null = the TF-level term), in regulator_weights order. */
  components: (string | null)[]
  betas: number[]
  /** Components of the TF without a series (left out: they do not enter the data term). */
  skipped: (string | null)[]
  /** Targets the TF regulates with α ≠ 0. */
  nTargets: number
  /** Full k × k curvature of the data term. */
  h: number[][]
  trace: number
  /** Smallest eigenvalue of H on the sum-zero subspace, and its direction in β space (unit length). */
  lambdaMin: number
  direction: number[]
  /** Regulariser curvature (same in every direction); NaN when the penalty scale is not known. */
  rho: number
  /** λ_min / ρ (null when ρ = 0 or not known). */
  ratio: number | null
  /** ‖β − mean(β)·1‖₂: distance from the equal split with the same Σβ (the minimum-norm split the L2 term favours). */
  distEqual: number
  equal: number
  setByRegulariser: boolean
  notDetermined: boolean
}

/** Curvature of the β regulariser for a loss type (TFOpt's minfn: λ1 = λ2 = 1e-6) and penalty scale (NaN: not known). */
export function regulariserCurvature(lossType: number, scale: number | null): number {
  return lossType === 5 ? 2 * LAM2 * (scale ?? NaN) : lossType === 6 ? 2 * LAM1 * (scale ?? NaN) : 0
}

export function transformSlope(raw: number, transform: string): number {
  if (transform === 'clip') return raw > 0 ? 1 : 0
  if (transform === 'softplus') return 1 / (1 + Math.exp(-raw))
  return 1
}

/** Relative floor of "not determined by the data": λ_min ≤ NULL_REL · trace(H). */
export const NULL_REL = 1e-12

/**
 * One row per TF with at least two components that have a series, in regulator_weights order. `threshold`: flag
 * "set by the regulariser" when ρ > 0 and λ_min < threshold · ρ.
 */
export function betaSplits(model: Model, lossType: number, scale: number | null, threshold = 10): BetaSplit[] {
  const { input } = model
  const n = model.n
  const N = input.targets.length * n
  const rho = regulariserCurvature(lossType, scale)
  const basisCache = new Map<number, number[][]>()
  const out: BetaSplit[] = []
  for (const s of model.tfs.values()) {
    const comps = s.components.filter((c) => c.hasSignal)
    if (comps.length < 2) continue
    const k = comps.length
    const xs = comps.map((c) => input.series.get(seriesKey(s.tf, c.component))!)
    const h = Array.from({ length: k }, () => new Array<number>(k).fill(0))
    let nTargets = 0
    for (const t of model.targets) {
      const j = t.tfs.indexOf(s.tf)
      if (j < 0 || t.alpha[j] === 0 || !Number.isFinite(t.alpha[j])) continue
      nTargets++
      for (let ti = 0; ti < n; ti++) {
        const raw = t.raw[ti]
        if (!Number.isFinite(raw)) continue
        const x = xs.map((y) => y[ti])
        if (!x.every(Number.isFinite)) continue
        const w = (transformSlope(raw, input.transform) * t.alpha[j]) ** 2
        if (w === 0) continue
        for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) h[a][b] += w * x[a] * x[b]
      }
    }
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) h[a][b] *= 2 / N
    const basis = basisCache.get(k) ?? basisCache.set(k, sumZeroBasis(k)).get(k)!
    const eig = jacobiEigen(project(h, basis))
    const lambdaMin = Math.max(0, eig.values[0])
    const v = eig.vectors[0]
    const direction = Array.from({ length: k }, (_, i) => basis.reduce((acc, q, m) => acc + v[m] * q[i], 0))
    const trace = h.reduce((acc, r, i) => acc + r[i], 0)
    const betas = comps.map((c) => c.beta)
    const equal = betas.reduce((a, b) => a + b, 0) / k
    out.push({
      tf: s.tf, components: comps.map((c) => c.component), betas, skipped: s.components.filter((c) => !c.hasSignal).map((c) => c.component),
      nTargets, h, trace, lambdaMin, direction, rho, ratio: rho > 0 ? lambdaMin / rho : null,
      distEqual: Math.sqrt(betas.reduce((a, b) => a + (b - equal) ** 2, 0)), equal,
      setByRegulariser: rho > 0 && lambdaMin < threshold * rho,
      notDetermined: lambdaMin <= NULL_REL * trace,
    })
  }
  return out
}
