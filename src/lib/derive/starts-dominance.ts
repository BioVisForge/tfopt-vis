/**
 * Dominant TF of every target in every start (ms-dominance, audit B14): the engine's `dominance` (TFOpt's
 * regulatory.analyze) on each start's α and β from multistart_parameters. The selected start reproduces
 * target_dominant_regulators (unit-tested).
 */
import { Model, type ModelInput } from '../resim/engine'
import { withStart } from '../resim/scenario'
import type { StartParam, StartRow } from './starts'

export interface DominanceCell {
  mrna: string
  start: number
  selected: boolean
  /** null when the target has no dominant TF in this start (incomplete, or every contribution 0). */
  tf: string | null
  share: number | null
}

export interface DominanceAgreement {
  mrna: string
  /** Fraction of the starts whose dominant TF is the selected start's (null without a selected start). */
  agreement: number | null
  n: number
  selectedTf: string | null
}

export function dominanceAcrossStarts(input: ModelInput, params: StartParam[], starts: StartRow[]): { cells: DominanceCell[]; agree: DominanceAgreement[] } {
  const cells: DominanceCell[] = []
  for (const st of starts) {
    if (!params.some((p) => p.start === st.start)) continue
    for (const d of new Model(withStart(input, params, st.start)).dominance())
      cells.push({ mrna: d.mrna, start: st.start, selected: st.selected, tf: d.dominant_overall, share: Number.isFinite(d.dominant_overall_share) ? d.dominant_overall_share : null })
  }
  const agree = input.targets.map((mrna) => {
    const cs = cells.filter((c) => c.mrna === mrna)
    const ref = cs.find((c) => c.selected)
    return { mrna, n: cs.length, selectedTf: ref?.tf ?? null, agreement: ref && cs.length ? cs.filter((c) => c.tf === ref.tf).length / cs.length : null }
  })
  return { cells, agree }
}
