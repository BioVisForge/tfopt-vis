import type { LoadedBundle } from '../../model/bundle'
import { bool, num, str } from '../../transforms/table'

export const DOM_WINDOWS = ['overall', 'early', 'middle', 'late'] as const

export interface DomRow {
  mrna: string
  complete: boolean
  n: number
  /** Per window: the dominant TF and its share (null when TFOpt has none). */
  tf: Record<(typeof DOM_WINDOWS)[number], string | null>
  share: Record<(typeof DOM_WINDOWS)[number], number | null>
}

/** tables/target_dominant_regulators (TFOpt regulatory.analyze). */
export async function domRows(b: LoadedBundle): Promise<DomRow[]> {
  const t = await b.table('target_dominant_regulators')
  const M = str(t, 'mrna'), C = bool(t, 'complete'), N = num(t, 'n_regulators')
  const D = Object.fromEntries(DOM_WINDOWS.map((w) => [w, str(t, `dominant_${w}`)]))
  const S = Object.fromEntries(DOM_WINDOWS.map((w) => [w, num(t, `dominant_${w}_share`)]))
  return Array.from({ length: t.rows }, (_, i) => ({
    mrna: M[i]!, complete: C[i] === true, n: N[i],
    tf: Object.fromEntries(DOM_WINDOWS.map((w) => [w, D[w][i]])) as DomRow['tf'],
    share: Object.fromEntries(DOM_WINDOWS.map((w) => [w, Number.isFinite(S[w][i]) ? S[w][i] : null])) as DomRow['share'],
  }))
}
