/** Panels of the "network" section (docs/design/MAPPING.md §3). */
import type { PanelDef, Requirement } from '../types'
import { KO } from '../requirements'
import Graph from './Graph.svelte'
import Degree from './Degree.svelte'

const EDGES: Requirement = { table: 'network_edges', columns: ['tf', 'mrna', 'alpha', 'signed_auc', 'delta_auc', 'sign', 'weight'] }
const NODES: Requirement = { table: 'network_nodes', columns: ['node', 'kind', 'label', 'degree'] }

export const PANELS_NETWORK: PanelDef[] = [
  { id: 'net-graph', topic: 'network', title: 'TF → target network', requires: [EDGES, NODES, KO], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.networks.build_network', audit: ['F20', 'F21', 'F22'] },
    description: 'Every edge from TF to target mRNA, coloured by sign and sized by weight in contribution, knockout or α mode (TFOpt’s widths and node sizes); filters by α, TF, target and sign.', tikz: { rowMm: 7 }, component: Graph },
  { id: 'net-degree', topic: 'network', title: 'Node degree', requires: [NODES], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.networks.build_network (network_nodes)', audit: ['F22'] },
    description: 'How many targets each TF reaches and how many TFs each target mRNA has.', tikz: { aspect: 0.7 }, component: Degree },
]
