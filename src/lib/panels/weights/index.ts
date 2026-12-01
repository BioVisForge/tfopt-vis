/** Panels of the "weights" section (docs/design/MAPPING.md §3). */
import type { PanelDef } from '../types'
import { ALPHA, BETA } from '../requirements'
import AlphaMatrix from './AlphaMatrix.svelte'
import AlphaTarget from './AlphaTarget.svelte'
import Vertex from './Vertex.svelte'
import Beta from './Beta.svelte'
import WDist from './Dist.svelte'
import BoundPressure from './BoundPressure.svelte'

const ALPHA_SUMMARY = { table: 'alpha_summary', columns: ['mrna', 'n_regulators', 'alpha_sum', 'n_zero_alpha'] }
const PRESSURE = { table: 'beta_bound_pressure', columns: ['tf', 'psite', 'beta', 'at_bound', 'outside_bounds'] }

export const PANELS_WEIGHTS: PanelDef[] = [
  { id: 'w-alpha-matrix', topic: 'weights', title: 'α matrix (target × TF)', requires: [ALPHA], minSchema: '1.0',
    source: { fn: 'edge_weights', audit: ['F1', 'B8'] },
    description: 'α of every edge on a target × TF grid; empty cells have no edge.', tikz: { rowMm: 4.5 }, component: AlphaMatrix },
  { id: 'w-alpha-target', topic: 'weights', title: 'α composition per target', requires: [ALPHA, ALPHA_SUMMARY], minSchema: '1.0',
    source: { fn: 'edge_weights, alpha_summary', audit: ['F1', 'B8'] },
    description: 'Stacked α of each target’s TFs (Σ = 1), single-driver targets first, with the number of TFs and of zero α.', tikz: { rowMm: 4.5, options: { legend: 'bottom' } }, component: AlphaTarget },
  { id: 'w-vertex', topic: 'weights', title: 'α at the simplex vertices', requires: [ALPHA, ALPHA_SUMMARY], minSchema: '1.0',
    source: { fn: 'edge_weights, alpha_summary', audit: ['B8'] },
    description: 'Which α are 0, 1 or in between: the boundary pattern of the solution (vertex solutions).', tikz: { rowMm: 4.5 }, component: Vertex },
  { id: 'w-beta', topic: 'weights', title: 'β per TF component', requires: [BETA, PRESSURE], minSchema: '1.0',
    source: { fn: 'regulator_weights, beta_bound_pressure', audit: ['F2'] },
    description: 'Signed β with its bounds, at-bound components flagged, the TF-level term labelled by its series (protein or mRNA); share of Σ|β| on the TF-level term vs the sites.', tikz: { rowMm: 4.5, columns: 1 }, component: Beta },
  { id: 'w-dist', topic: 'weights', title: 'Distributions of α and β', requires: [ALPHA, BETA], minSchema: '1.0',
    source: { fn: 'edge_weights, regulator_weights', audit: ['F7', 'F8', 'F9', 'F10'] },
    description: 'ECDF of α and of β, each on its own scale, with every value marked; α’s 0 and 1 and β’s bounds marked, TF-level and site β apart.', tikz: { aspect: 0.7, columns: 2 }, component: WDist },
  { id: 'w-bound-pressure', topic: 'weights', title: 'β at bounds per TF', requires: [PRESSURE, BETA], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.regulatory.analyze (beta_bound_pressure)', audit: ['F14', 'B8'] },
    description: 'β components at the lower bound, the upper bound or inside, per TF.', tikz: { rowMm: 4.5 }, component: BoundPressure },
]
