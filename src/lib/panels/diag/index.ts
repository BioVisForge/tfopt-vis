/** Panels of the "diag" section (docs/design/MAPPING.md §3). */
import type { PanelDef } from '../types'
import { ALPHA, BETA, MS, OBS, PARAMS, SERIES } from '../requirements'
import Objective from './Objective.svelte'
import Constraints from './Constraints.svelte'
import Kkt from './Kkt.svelte'
import KktMult from './KktMult.svelte'
import Reconstruction from './Reconstruction.svelte'
import Negative from './Negative.svelte'
import OtherTables from './OtherTables.svelte'

export const PANELS_DIAG: PanelDef[] = [
  { id: 'diag-objective', topic: 'diag', title: 'Objective per start', requires: [MS, PARAMS, OBS, ALPHA, BETA, SERIES], minSchema: '1.0',
    source: { fn: 'tfopt.local.objfn.minfn.objective_', audit: ['B16'] },
    description: 'Every start’s objective recomputed in the browser from its α and β, split into data term and β regulariser, against multistart.objective and diagnostics.json.', tikz: { rowMm: 4, columns: 1 }, component: Objective },
  { id: 'diag-constraints', topic: 'diag', title: 'Constraint checks', requires: [{ table: 'constraint_checks', columns: ['check', 'label', 'residual', 'tolerance', 'passed'] }], minSchema: '1.0',
    source: { fn: 'tfopt bundle (constraint_checks)', audit: ['B17'] },
    description: 'Residual of every constraint of the selected start against its tolerance (log scale): |Σα − 1| per target, |Σβ − 1| per TF, and bound violations. Failed checks first.', tikz: { rowMm: 4, columns: 1 }, component: Constraints },
  { id: 'diag-kkt', topic: 'diag', title: 'KKT conditions', requires: [{ table: 'kkt_conditions', columns: ['condition', 'residual', 'tolerance', 'passed', 'source'] }], minSchema: '1.0',
    source: { fn: 'tfopt bundle (kkt_conditions)', audit: ['B17'] },
    description: 'Stationarity, primal and dual feasibility and complementary slackness of the selected start against their tolerances.', tikz: { rowMm: 5, columns: 1 }, component: Kkt },
  { id: 'diag-kkt-mult', topic: 'diag', title: 'Lagrange multipliers', requires: [{ table: 'kkt_multipliers', columns: ['kind', 'index', 'label', 'value'] }], minSchema: '1.0',
    source: { fn: 'tfopt bundle (kkt_multipliers)', audit: ['B17'] },
    description: 'Multipliers of the sum-to-one constraints and of the active bounds, largest |value| first.', tikz: { rowMm: 4 }, component: KktMult },
  { id: 'diag-reconstruction', topic: 'diag', title: 'Reconstruction check', requires: [{ table: 'reconstruction', columns: ['mrna', 'max_abs_error', 'tolerance', 'reproduced'] }], minSchema: '1.0',
    source: { fn: 'tfopt.bundle.build (reconstruction)', audit: ['B18'] },
    description: 'TFOpt’s check that each target’s estimate is reproduced from the series, α, β and the transform, next to the viewer’s own recomputation: max |error| against the tolerance.', tikz: { rowMm: 4, columns: 1 }, component: Reconstruction },
  { id: 'diag-negative', topic: 'diag', title: 'Negative predictions', requires: [{ table: 'prediction_check', columns: ['mrna', 'min_prediction', 'negative_points', 'negative'] }], minSchema: '1.0',
    source: { fn: 'tfopt bundle (prediction_check)', audit: ['B19'] },
    description: 'Smallest summed prediction per target before the transform; targets that go negative (hidden by clip in Estimated) first.', tikz: { rowMm: 4 }, component: Negative },
  { id: 'diag-other', topic: 'diag', title: 'Other tables', requires: [], minSchema: '1.0',
    source: { fn: null, audit: ['newer-minor'] },
    description: 'Tables of a newer bundle minor version that this viewer does not know, shown as raw data rather than dropped.', tikz: {}, component: OtherTables },
]
