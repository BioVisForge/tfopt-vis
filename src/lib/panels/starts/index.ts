/** Panels of the "starts" section (docs/design/MAPPING.md §3). */
import type { PanelDef, Requirement } from '../types'
import { ALPHA, BETA, CONV, MS, OBS, PARAMS, SERIES } from '../requirements'
import Rank from './Rank.svelte'
import Convergence from './Convergence.svelte'
import Spread from './Spread.svelte'
import BetaSplit from './BetaSplit.svelte'
import Dominance from './Dominance.svelte'
import Kkt from './Kkt.svelte'

const CONV_STRIPS: Requirement = { table: 'convergence', columns: ['start', 'rank', 'delta_from_best', 'constr_violation', 'runtime_s', 'param_l2_norm', 'nit', 'success'] }

export const PANELS_STARTS: PanelDef[] = [
  { id: 'ms-rank', topic: 'starts', title: 'Objective by start', requires: [MS], minSchema: '1.0',
    source: { fn: 'tfopt.local.exporter.plotout.plot_multistart_summary_runtime_overlay', audit: ['P3', 'B11'] },
    description: 'Final objective of every start by rank, coloured by status (accepted, converged but not accepted, not converged) or run time; the selected start ringed; log or linear y.', tikz: { aspect: 0.55 }, component: Rank },
  { id: 'ms-convergence', topic: 'starts', title: 'Convergence per start', requires: [CONV_STRIPS], minSchema: '1.0',
    source: { fn: 'tfopt multistart summary (convergence)', audit: ['D3', 'B11'] },
    description: 'Gap to the best objective, constraint violation, run time, parameter norm and iterations of every start.', tikz: { aspect: 0.5, columns: 2 }, component: Convergence },
  { id: 'ms-spread', topic: 'starts', title: 'Spread of α and β over near-best starts', requires: [PARAMS, MS], minSchema: '1.0',
    source: { fn: null, audit: ['B12'] },
    description: 'Range of every weight over the accepted starts within δ of the best objective (δ adjustable): which weights the data determine and which vary freely.', tikz: { rowMm: 4 }, component: Spread },
  { id: 'ms-beta-split', topic: 'starts', title: 'β splits: data or regulariser?', requires: [PARAMS, MS, ALPHA, BETA, SERIES, OBS], minSchema: '1.0',
    source: { fn: null, audit: ['B13'] },
    description: 'Per TF with two or more β components: curvature of the data term along the Σβ-preserving directions against the regulariser’s, the split’s distance from the equal split and its spread over near-best starts; splits that only the L2 term pins down are flagged.', tikz: { rowMm: 5, columns: 1 }, component: BetaSplit },
  { id: 'ms-dominance', topic: 'starts', title: 'Dominant TF across starts', requires: [PARAMS, MS, SERIES, ALPHA, BETA, OBS], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.regulatory.analyze (target_dominant_regulators, recomputed per start)', audit: ['B14'] },
    description: 'Each target’s dominant TF in every start, recomputed from that start’s weights; targets where the starts disagree first.', tikz: { rowMm: 5, options: { legend: 'top' } }, component: Dominance },
  { id: 'ms-kkt', topic: 'starts', title: 'KKT conditions per start', requires: [CONV, MS], minSchema: '1.0',
    source: { fn: 'tfopt optimality check (convergence.kkt_*)', audit: ['B15'] },
    description: 'Stationarity, primal feasibility, dual feasibility and complementary slackness of every start against their tolerances (log scale).', tikz: { rowMm: 4, columns: 1 }, component: Kkt },
]
