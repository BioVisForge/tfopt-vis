import type { LoadedBundle } from '../../model/bundle'
import { bool, num, str } from '../../transforms/table'

export interface LoadRow {
  tf: string
  n: number
  complete: boolean
  load: number | null
  known: number | null
  act: number | null
  supp: number | null
  frac: number | null
}
const v = (x: number) => (Number.isFinite(x) ? x : null)

/** tables/regulatory_load (TFOpt regulatory.analyze), in the table's order (by total load). */
export async function loadRows(b: LoadedBundle): Promise<LoadRow[]> {
  const t = await b.table('regulatory_load')
  const T = str(t, 'tf'), N = num(t, 'n_targets'), C = bool(t, 'complete'), L = num(t, 'total_load_auc_abs'), A = num(t, 'activating_auc'), S = num(t, 'suppressing_auc'), F = num(t, 'frac_beta_at_bound')
  const K = 'known_load_auc_abs' in t.columns ? num(t, 'known_load_auc_abs') : null
  return Array.from({ length: t.rows }, (_, i) => ({ tf: T[i]!, n: N[i], complete: C[i] === true, load: v(L[i]), known: K ? v(K[i]) : null, act: v(A[i]), supp: v(S[i]), frac: v(F[i]) }))
}

/** Note naming the TFs whose load is null (an edge without activity): they are listed, not dropped silently. */
export function incompleteNote(rows: LoadRow[]): string[] {
  const inc = rows.filter((r) => r.load === null)
  return inc.length ? [`Incomplete TFs (some edge has no activity: total load null, not drawn): ${inc.map((r) => `${r.tf}${r.known !== null ? ` (known part ${r.known.toPrecision(3)})` : ''}`).join(', ')}.`] : []
}
