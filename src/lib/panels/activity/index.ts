/** Panels of the "activity" section (docs/design/MAPPING.md §3). */
import type { PanelDef } from '../types'
import { ACT, ALPHA, BETA, OBS, SERIES } from '../requirements'
import ActLines from './Lines.svelte'
import ActHeatmap from './Heatmap.svelte'
import ActSeries from './Series.svelte'
import ActAlignment from './Alignment.svelte'
import ActSummary from './Summary.svelte'
import ActComponents from './Components.svelte'

export const PANELS_ACTIVITY: PanelDef[] = [
  { id: 'act-lines', topic: 'activity', title: 'TF activity A_i(t)', requires: [ACT], minSchema: '1.0',
    source: { fn: 'tfopt.bundle.build._signal_tables (tf_activity)', audit: ['B4'] },
    description: 'A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t) of every TF over time; the TF chosen in the context bar is highlighted.', tikz: { aspect: 0.55 }, component: ActLines },
  { id: 'act-heatmap', topic: 'activity', title: 'TF × time activity', requires: [ACT], minSchema: '1.0',
    source: { fn: 'tfopt.bundle.build._signal_tables (tf_activity)', audit: ['B4'] },
    description: 'All activities at once, diverging around 0 (negative β can make an activity negative); missing activities are empty cells.', tikz: { rowMm: 4 }, component: ActHeatmap },
  { id: 'act-series', topic: 'activity', title: 'Components of a TF’s activity', requires: [SERIES, BETA, ALPHA, OBS], minSchema: '1.0',
    source: { fn: 'resim/tf_series, regulator_weights (tfopt.processing.tfseries)', audit: ['B5'] },
    description: 'The selected TF’s series on the RNA grid, the TF-level series X labelled by its source (input1 protein row or input3 mRNA fallback) and the sites S, raw or β-weighted with A_i(t) as their sum.', tikz: { aspect: 0.55, options: { legend: 'bottom' } }, component: ActSeries },
  { id: 'act-alignment', topic: 'activity', title: 'Time alignment of input1 (MS grid → RNA times)', requires: [SERIES], minSchema: '1.0',
    source: { fn: 'tfopt.processing.tfseries.align_to_rna', audit: ['B6'] },
    description: 'The selected TF’s input1 series on the MS grid and the values the model used at the RNA times: copied where the grid has the time, PCHIP-interpolated otherwise; the mRNA fallback is on the RNA grid already.', tikz: { aspect: 0.55, options: { legend: 'bottom' } }, component: ActAlignment },
  { id: 'act-summary', topic: 'activity', title: 'Regulatory effect per TF', requires: [{ table: 'regulatory_effect_summary', columns: ['tf', 'complete', 'protein_signed_auc', 'phosphosite_signed_auc', 'effective_signed_auc', 'effective_absolute_auc', 'effective_peak_abs'] }], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.regulatory.analyze', audit: ['B7'] },
    description: 'Per TF: signed AUC of the TF-level term vs the sites, the effective AUC and peak of A_i(t), incomplete TFs marked.', tikz: { rowMm: 4.5 }, component: ActSummary },
  { id: 'act-components', topic: 'activity', title: 'Components of a TF', requires: [{ table: 'protein_phosphosite_components', columns: ['tf', 'psite', 'component', 'beta', 'has_signal', 'required_missing', 'source', 'signed_auc', 'absolute_auc'] }], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.regulatory.analyze', audit: ['B7'] },
    description: 'The selected TF’s TF-level term and sites: signed or absolute AUC of β·series, β, with or without a series.', tikz: { rowMm: 6 }, component: ActComponents },
]
