/**
 * α and β rows of a bundle for the weights panels (edge_weights, regulator_weights, beta_bound_pressure,
 * alpha_summary). Adapted from kinopt-vis src/lib/panels/weights/load.ts (site → target mRNA, kinase → TF; see NOTICE).
 * Null means missing: a missing α or β is NaN here and never drawn as 0.
 */
import type { LoadedBundle } from '../model/bundle'
import type { Table } from '../model/types'
import { bool, num, str } from '../transforms/table'

export interface AlphaRow {
  /** Target mRNA (input3 GeneID). */
  mrna: string
  tf: string
  alpha: number
}

export interface BetaRow {
  tf: string
  /** Phosphosite; null = the TF-level term. */
  component: string | null
  /** regulator_weights.source: protein, mrna, first_site (TF-level) or site; null for workbooks without it. */
  source: string | null
  /** Display name of the component: the site, or "TF-level (protein)" / "TF-level (mRNA)" … */
  label: string
  isTfLevel: boolean
  beta: number
  lower: number
  upper: number
}

/** Label of a TF-level β row from its regulator_weights.source. */
export function tfLevelLabel(source: string | null): string {
  switch (source) {
    case 'protein':
      return 'TF-level (protein)'
    case 'mrna':
      return 'TF-level (mRNA)'
    case 'first_site':
      return 'TF-level (first site)'
    default:
      return 'TF-level'
  }
}

export function alphaRowsOf(t: Table): AlphaRow[] {
  const M = str(t, 'mrna'), T = str(t, 'tf'), A = num(t, 'alpha')
  return Array.from({ length: t.rows }, (_, i) => ({ mrna: M[i]!, tf: T[i]!, alpha: A[i] }))
}

export function betaRowsOf(t: Table): BetaRow[] {
  const T = str(t, 'tf'), C = str(t, 'component'), S = str(t, 'source'), B = num(t, 'beta'), L = num(t, 'lower'), U = num(t, 'upper')
  return Array.from({ length: t.rows }, (_, i) => ({
    tf: T[i]!, component: C[i], source: S[i], label: C[i] === null ? tfLevelLabel(S[i]) : C[i]!, isTfLevel: C[i] === null, beta: B[i], lower: L[i], upper: U[i],
  }))
}

export async function alphaRows(b: LoadedBundle): Promise<AlphaRow[]> {
  return alphaRowsOf(await b.table('edge_weights'))
}

export async function betaRows(b: LoadedBundle): Promise<BetaRow[]> {
  return betaRowsOf(await b.table('regulator_weights'))
}

/** A vertex α: 0 or 1 within `tol` (α ∈ [0, 1]). */
export function vertexClass(a: number, tol = 1e-8): 'α = 0' | 'α = 1' | 'interior' {
  return a <= tol ? 'α = 0' : a >= 1 - tol ? 'α = 1' : 'interior'
}

export type BetaStatus = 'positive' | 'negative' | 'at a bound' | 'outside bounds' | 'missing'

/** Status of a β against its bounds; `atBound` / `outside` from beta_bound_pressure win when given. */
export function betaStatus(r: Pick<BetaRow, 'beta' | 'lower' | 'upper'>, flags?: { atBound: boolean | null; outside: boolean | null }, tol = 1e-9): BetaStatus {
  if (!Number.isFinite(r.beta)) return 'missing'
  const outside = flags?.outside ?? (r.beta < r.lower - tol || r.beta > r.upper + tol)
  if (outside) return 'outside bounds'
  const at = flags?.atBound ?? (r.beta <= r.lower + tol || r.beta >= r.upper - tol)
  if (at) return 'at a bound'
  return r.beta < 0 ? 'negative' : 'positive'
}

export interface Pressure {
  tf: string
  psite: string | null
  beta: number
  atBound: boolean | null
  outside: boolean | null
}

/** beta_bound_pressure rows. */
export function pressureRowsOf(t: Table): Pressure[] {
  const T = str(t, 'tf'), P = str(t, 'psite'), B = num(t, 'beta'), A = bool(t, 'at_bound'), O = bool(t, 'outside_bounds')
  return Array.from({ length: t.rows }, (_, i) => ({ tf: T[i]!, psite: P[i], beta: B[i], atBound: A[i], outside: O[i] }))
}

export const pressureKey = (tf: string, psite: string | null) => `${tf}\u0000${psite ?? ''}`

export interface PressureCount {
  tf: string
  n: number
  lower: number
  upper: number
  outside: number
  inside: number
  /** Components at (or outside) a bound / all components. */
  frac: number
}

/**
 * Per TF: components at the lower bound, at the upper bound, outside the bounds, inside. Which bound comes from β vs
 * the TF's bounds in regulator_weights (beta_bound_pressure has only the flag); without bounds an at-bound β counts
 * as "lower" when negative. Most constrained TF first.
 */
export function pressureCounts(p: Pressure[], betas: BetaRow[]): PressureCount[] {
  const bounds = new Map(betas.map((b) => [b.tf, { lower: b.lower, upper: b.upper }]))
  const by = new Map<string, PressureCount>()
  for (const r of p) {
    const c = by.get(r.tf) ?? by.set(r.tf, { tf: r.tf, n: 0, lower: 0, upper: 0, outside: 0, inside: 0, frac: 0 }).get(r.tf)!
    c.n++
    if (r.outside) c.outside++
    else if (r.atBound) {
      const bd = bounds.get(r.tf)
      const mid = bd ? (bd.lower + bd.upper) / 2 : 0
      if (r.beta < mid) c.lower++
      else c.upper++
    } else c.inside++
  }
  const out = [...by.values()]
  for (const c of out) c.frac = c.n ? (c.lower + c.upper + c.outside) / c.n : 0
  return out.sort((a, b) => b.frac - a.frac || b.n - a.n || (a.tf < b.tf ? -1 : 1))
}

/** Step points of an empirical CDF (share of values ≤ x); non-finite values are left out. */
export function ecdf(v: number[]): { x: number; p: number }[] {
  const s = v.filter(Number.isFinite).sort((x, y) => x - y)
  return s.flatMap((x, i) => [{ x, p: i / s.length }, { x, p: (i + 1) / s.length }])
}

export interface AlphaTarget {
  mrna: string
  max: number
  sum: number
  n: number
  /** From alpha_summary when present. */
  nRegulators: number | null
  nZero: number | null
}

/** Per target: largest α and Σα (edge_weights), with alpha_summary's counts; single-driver targets first. */
export function alphaTargets(rows: AlphaRow[], summary?: Table | null): AlphaTarget[] {
  const s = new Map<string, { nReg: number; nZero: number }>()
  if (summary) {
    const M = str(summary, 'mrna'), R = num(summary, 'n_regulators'), Z = num(summary, 'n_zero_alpha')
    for (let i = 0; i < summary.rows; i++) s.set(M[i]!, { nReg: R[i], nZero: Z[i] })
  }
  const by = new Map<string, AlphaRow[]>()
  for (const r of rows) (by.get(r.mrna) ?? by.set(r.mrna, []).get(r.mrna)!).push(r)
  const fin = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : null)
  return [...by.entries()]
    .map(([mrna, rs]) => {
      const a = rs.map((r) => r.alpha).filter(Number.isFinite)
      return { mrna, max: a.length ? Math.max(...a) : NaN, sum: a.reduce((x, y) => x + y, 0), n: rs.length, nRegulators: fin(s.get(mrna)?.nReg), nZero: fin(s.get(mrna)?.nZero) }
    })
    .sort((a, b) => b.max - a.max)
}
