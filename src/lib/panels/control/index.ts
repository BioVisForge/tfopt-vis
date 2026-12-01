/** Panels of the "control" section (docs/design/MAPPING.md §3). */
import type { PanelDef, Requirement } from '../types'
import { EST, KO, LOAD, OBS } from '../requirements'
import Decomposition from './Decomposition.svelte'
import EdgeContrib from './EdgeContrib.svelte'
import Dominance from './Dominance.svelte'
import DominanceDist from './DominanceDist.svelte'
import LoadBar from './LoadBar.svelte'
import LoadBreadth from './LoadBreadth.svelte'
import LoadPressure from './LoadPressure.svelte'
import ActSupp from './ActSupp.svelte'
import KoDist from './KoDist.svelte'
import KoTop from './KoTop.svelte'
import KoMatrix from './KoMatrix.svelte'
import KoTarget from './KoTarget.svelte'
import KoSensitivity from './KoSensitivity.svelte'

const CONTRIB: Requirement = { table: 'contributions', columns: ['mrna', 'tf', 'time', 'contribution'] }
const WIN = ['early', 'middle', 'late'].flatMap((w) => [`absolute_auc_${w}`, `signed_auc_${w}`])
const EDGE: Requirement = { table: 'edge_contributions', columns: ['mrna', 'tf', 'alpha', 'complete', 'signed_auc', 'absolute_auc', 'activating_auc', 'suppressing_auc', ...WIN] }
const DOM: Requirement = {
  table: 'target_dominant_regulators',
  columns: ['mrna', 'complete', 'n_regulators', ...['overall', 'early', 'middle', 'late'].flatMap((w) => [`dominant_${w}`, `dominant_${w}_share`])],
}
const FN = 'tfopt.fitanalysis.regulatory.analyze'

export const PANELS_CONTROL: PanelDef[] = [
  { id: 'ctl-decomposition', topic: 'control', title: 'Target reconstruction and contributions', requires: [CONTRIB, { table: 'edge_contributions', columns: ['mrna', 'tf', 'absolute_auc'] }, OBS, EST], minSchema: '1.0',
    source: { fn: `${FN} (contributions, edge_contributions)`, audit: ['B9'] },
    description: 'Observed, estimated and the contributions α_ji·A_i(t) of the selected target’s TFs with the largest integrated |contribution| (top k adjustable); the run’s transform is noted.', tikz: { aspect: 0.6, options: { legend: 'bottom' } }, component: Decomposition },
  { id: 'ctl-edge', topic: 'control', title: 'Contributions of each TF to a target', requires: [EDGE], minSchema: '1.0',
    source: { fn: `${FN} (edge_contributions)`, audit: ['B9'] },
    description: 'Signed, absolute, activating and suppressing AUC of each TF’s contribution to the selected target, and the AUC per early / middle / late window.', tikz: { rowMm: 4 }, component: EdgeContrib },
  { id: 'ctl-dominance', topic: 'control', title: 'Dominant TF per time window', requires: [DOM], minSchema: '1.0',
    source: { fn: `${FN} (target_dominant_regulators)`, audit: ['F15'] },
    description: 'Share of the dominant TF of every target, overall and in the early, middle and late windows, labelled with the TF.', tikz: { rowMm: 5 }, component: Dominance },
  { id: 'ctl-dominance-dist', topic: 'control', title: 'Distribution of the dominant TF’s share', requires: [DOM], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (dominant_overall_share histogram)', audit: ['F15'] },
    description: 'Histogram (20 bins) of the overall share of each target’s dominant TF: near 1, one TF drives the target.', tikz: { aspect: 0.6 }, component: DominanceDist },
  { id: 'ctl-load', topic: 'control', title: 'TF regulatory load', requires: [LOAD], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (regulatory_load)', audit: ['F12'] },
    description: 'Total integrated |contribution| each TF routes to its targets, top 25; incomplete TFs listed.', tikz: { rowMm: 4.5 }, component: LoadBar },
  { id: 'ctl-breadth-load', topic: 'control', title: 'TF breadth vs regulatory load', requires: [LOAD], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (regulatory_load)', audit: ['F13'] },
    description: 'Number of targets against total load; TFs above a threshold labelled.', tikz: { aspect: 0.75 }, component: LoadBreadth },
  { id: 'ctl-pressure-load', topic: 'control', title: 'β bound pressure vs regulatory load', requires: [LOAD], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (regulatory_load)', audit: ['F14'] },
    description: 'Fraction of each TF’s β at a bound against its total load.', tikz: { aspect: 0.75 }, component: LoadPressure },
  { id: 'ctl-act-supp', topic: 'control', title: 'Activating and suppressing load per TF', requires: [LOAD], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (regulatory_load)', audit: ['F18'] },
    description: 'Activating (green) and suppressing (red) AUC of each TF’s contributions as diverging bars, in the table’s order (by load).', tikz: { rowMm: 5 }, component: ActSupp },
  { id: 'ko-dist', topic: 'control', title: 'Distribution of knockout effects', requires: [KO], minSchema: '1.0',
    source: { fn: `${FN} (knockout_effects)`, audit: ['F17', 'B10'] },
    description: 'Histogram (25 bins) of ΔAUC over every (target, TF) knockout: positive = the TF raises the target.', tikz: { aspect: 0.55 }, component: KoDist },
  { id: 'ko-top', topic: 'control', title: 'Strongest knockout effects', requires: [KO], minSchema: '1.0',
    source: { fn: `${FN} (knockout_effects)`, audit: ['B10'] },
    description: 'The 20 largest positive and 20 most negative ΔAUC, labelled “target ← TF”.', tikz: { rowMm: 4.5, columns: 1 }, component: KoTop },
  { id: 'ko-matrix', topic: 'control', title: 'TF × target knockout heatmap', requires: [KO], minSchema: '1.0',
    source: { fn: `${FN} (knockout_effects)`, audit: ['B10'] },
    description: 'Knockout effect (ΔAUC, Δpeak or peak effect) of every TF on every target, diverging around 0; empty cells have no edge.', tikz: { rowMm: 4.5 }, component: KoMatrix },
  { id: 'ko-target', topic: 'control', title: 'Knockouts of a target', requires: [KO], minSchema: '1.0',
    source: { fn: `${FN} (knockout_effects)`, audit: ['B10'] },
    description: 'ΔAUC of removing each TF of the selected target, largest first.', tikz: { rowMm: 6 }, component: KoTarget },
  { id: 'ko-sensitivity', topic: 'control', title: 'Targets most sensitive to a knockout', requires: [KO], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (max peak_effect per target)', audit: ['F16'] },
    description: 'Top 25 targets by the largest peak effect of removing one of their TFs, labelled with that TF.', tikz: { rowMm: 4.5 }, component: KoSensitivity },
]
