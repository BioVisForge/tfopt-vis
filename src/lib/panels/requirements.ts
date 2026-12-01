/** Table requirements shared by the panel definitions (columns of contract 1.0). */
import type { Requirement } from './types'

export const OBS: Requirement = { table: 'observed', columns: ['mrna', 'time', 'value'] }
export const EST: Requirement = { table: 'estimated', columns: ['mrna', 'time', 'value'] }
export const RES: Requirement = { table: 'residuals', columns: ['mrna', 'time', 'value'] }
export const FIT: Requirement[] = [OBS, EST, RES]
export const ALPHA: Requirement = { table: 'edge_weights', columns: ['mrna', 'tf', 'alpha'] }
export const BETA: Requirement = { table: 'regulator_weights', columns: ['tf', 'component', 'source', 'beta', 'lower', 'upper'] }
export const SERIES: Requirement = { table: 'tf_series', columns: ['tf', 'component', 'source', 'time', 'value'] }
export const ACT: Requirement = { table: 'tf_activity', columns: ['tf', 'time', 'activity'] }
export const KO: Requirement = { table: 'knockout_effects', columns: ['mrna', 'tf', 'complete', 'baseline_auc', 'knockout_auc', 'delta_auc', 'delta_peak', 'peak_effect'] }
export const LOAD: Requirement = { table: 'regulatory_load', columns: ['tf', 'n_targets', 'complete', 'total_load_auc_abs', 'activating_auc', 'suppressing_auc', 'frac_beta_at_bound'] }
export const MS: Requirement = { table: 'multistart', columns: ['start', 'seed', 'objective', 'success', 'residual', 'accepted', 'selected'] }
export const PARAMS: Requirement = { table: 'multistart_parameters', columns: ['start', 'index', 'parameter', 'mrna', 'tf', 'component', 'value'] }
export const CONV: Requirement = { table: 'convergence', columns: ['start', 'rank', 'objective', 'success', 'kkt_passed', 'kkt_stationarity', 'kkt_primal_feasibility', 'kkt_dual_feasibility', 'kkt_complementary_slackness'] }
