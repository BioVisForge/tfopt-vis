/**
 * Knockout effects (tables/knockout_effects, TFOpt regulatory.analyze) for the ko-* panels, and the TF × target grid
 * of ko-matrix. The grid follows kinopt-vis src/lib/resim/matrix.ts (kinopt.analysis.knockout_matrix, see NOTICE)
 * with TFOpt's keys: keep the top_pos largest and top_neg smallest effects, the max_tfs TFs and max_targets targets
 * with the largest Σ|effect|, both ordered by Σ|effect|; empty cells null.
 */
import type { LoadedBundle } from '../model/bundle'
import { bool, num, str } from '../transforms/table'

export interface Ko {
  mrna: string
  tf: string
  complete: boolean
  baseline: number | null
  knockout: number | null
  dAuc: number | null
  dPeak: number | null
  peak: number | null
}
const v = (x: number) => (Number.isFinite(x) ? x : null)

export async function koRows(b: LoadedBundle): Promise<Ko[]> {
  const t = await b.table('knockout_effects')
  const M = str(t, 'mrna'), T = str(t, 'tf'), C = bool(t, 'complete'), BA = num(t, 'baseline_auc'), KA = num(t, 'knockout_auc'), D = num(t, 'delta_auc'), DP = num(t, 'delta_peak'), PE = num(t, 'peak_effect')
  return Array.from({ length: t.rows }, (_, i) => ({ mrna: M[i]!, tf: T[i]!, complete: C[i] === true, baseline: v(BA[i]), knockout: v(KA[i]), dAuc: v(D[i]), dPeak: v(DP[i]), peak: v(PE[i]) }))
}

export const SIGN_NOTE =
  'ΔAUC = AUC(baseline − knockout) of the target’s prediction after the transform, with the TF removed from that target at fixed parameters (no refit, α not renormalised): positive = the TF raises the target, negative = it lowers it.'

export type KoMetric = 'dAuc' | 'dPeak' | 'peak'
export const KO_METRICS: { key: KoMetric; column: string; label: string }[] = [
  { key: 'dAuc', column: 'delta_auc', label: 'ΔAUC' },
  { key: 'dPeak', column: 'delta_peak', label: 'Δpeak' },
  { key: 'peak', column: 'peak_effect', label: 'peak effect' },
]

export interface KoCell {
  tf: string
  mrna: string
  tf_order: number
  target_order: number
  effect: number | null
  selected: boolean
}

/** pandas groupby(sorted keys) then sort_values(descending) keeps the key order on ties. */
function orderByAbsSum<T>(rows: T[], key: (r: T) => string, eff: (r: T) => number): string[] {
  const m = new Map<string, number>()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + Math.abs(eff(r)))
  return [...m.keys()].sort().map((k, i) => ({ k, v: m.get(k)!, i })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.k)
}

export function koMatrix(ko: { mrna: string; tf: string; effect: number | null }[], opts: { topPos?: number; topNeg?: number; maxTfs?: number; maxTargets?: number } = {}): KoCell[] {
  const { topPos = 80, topNeg = 80, maxTfs = 60, maxTargets = 120 } = opts
  let d = ko.filter((r): r is { mrna: string; tf: string; effect: number } => r.effect !== null && Number.isFinite(r.effect))
  if (!d.length) return []
  const idx = d.map((r, i) => ({ r, i }))
  const pos = [...idx].sort((a, b) => b.r.effect - a.r.effect || a.i - b.i).slice(0, topPos)
  const neg = [...idx].sort((a, b) => a.r.effect - b.r.effect || a.i - b.i).slice(0, topNeg)
  const seen = new Set<string>()
  d = [...pos, ...neg].map((x) => x.r).filter((r) => {
    const k = `${r.mrna}\u0000${r.tf}`
    return seen.has(k) ? false : (seen.add(k), true)
  })
  const tfTop = new Set(orderByAbsSum(d, (r) => r.tf, (r) => r.effect).slice(0, maxTfs))
  const tgTop = new Set(orderByAbsSum(d, (r) => r.mrna, (r) => r.effect).slice(0, maxTargets))
  d = d.filter((r) => tfTop.has(r.tf) && tgTop.has(r.mrna))
  const tfs = orderByAbsSum(d, (r) => r.tf, (r) => r.effect)
  const targets = orderByAbsSum(d, (r) => r.mrna, (r) => r.effect)
  const at = new Map(d.map((r) => [`${r.mrna}\u0000${r.tf}`, r.effect]))
  const out: KoCell[] = []
  tfs.forEach((tf, i) =>
    targets.forEach((mrna, j) => {
      const effect = at.get(`${mrna}\u0000${tf}`) ?? null
      out.push({ tf, mrna, tf_order: i, target_order: j, effect, selected: effect !== null })
    }),
  )
  return out
}
