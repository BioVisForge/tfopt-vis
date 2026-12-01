/** Panels of the "inputs" section (docs/design/MAPPING.md §3). */
import type { PanelDef } from '../types'
import { ALPHA, BETA, OBS } from '../requirements'
import Degree from './Degree.svelte'
import Availability from './Availability.svelte'
import Range from './Range.svelte'

export const PANELS_INPUTS: PanelDef[] = [
  { id: 'in-degree', topic: 'inputs', title: 'TFs per target, targets per TF', requires: [{ table: 'edge_weights', columns: ['mrna', 'tf'] }], minSchema: '1.0',
    source: { fn: null, audit: ['B20'] },
    description: 'How many TFs regulate each target and how many targets each TF reaches, with the input4 edges TFOpt left out because the TF has no input1 or input3 series.', tikz: { columns: 2 }, component: Degree },
  { id: 'in-availability', topic: 'inputs', title: 'Data availability', requires: [OBS, BETA, ALPHA], minSchema: '1.0',
    source: { fn: 'tfopt.processing.tfseries', audit: ['B21'] },
    description: 'Per TF which inputs exist (input1 protein row, input1 sites, input3 mRNA) and which the model used, and which observed target values are missing at each time point; missing values are marked, never filled.', tikz: { rowMm: 3.5 }, component: Availability },
  { id: 'in-range', topic: 'inputs', title: 'Observed range per target', requires: [OBS], minSchema: '1.0',
    source: { fn: null, audit: ['B21'] },
    description: 'Minimum to maximum of each target’s observed values with the mean, sorted by the mean.', tikz: { aspect: 0.55, options: { xRotate: 45 } }, component: Range },
]
