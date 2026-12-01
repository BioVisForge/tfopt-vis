/** Panels of the "fit" section (docs/design/MAPPING.md §3). */
import type { PanelDef } from '../types'
import { FIT } from '../requirements'
import Target from './Target.svelte'
import Gof from './Gof.svelte'
import ResidDiag from './ResidDiag.svelte'
import ResidTime from './ResidTime.svelte'
import ResidTarget from './ResidTarget.svelte'
import Heatmap from './Heatmap.svelte'
import TargetMetrics from './TargetMetrics.svelte'
import Auc from './Auc.svelte'
import Frechet from './Frechet.svelte'

export const PANELS_FIT: PanelDef[] = [
  { id: 'fit-target', topic: 'fit', title: 'Observed vs estimated per target', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.local.exporter.plotout.plot_estimated_vs_observed', audit: ['P1', 'P2', 'N1', 'B1'] },
    description: 'Observed (dashed, squares) and estimated (solid) series of the selected target, or of every target, over minutes, with the residuals underneath.', tikz: { aspect: 0.5, columns: 1 }, component: Target },
  { id: 'fit-gof', topic: 'fit', title: 'Goodness of fit', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.helpers.plotter.plot_goodness_of_fit', audit: ['F4'] },
    description: 'Every observed point against its estimate, with y = x and TFOpt’s ±1.96 / ±2.576 × SD(estimated − observed) bands; each target labelled at its first point outside the 95 % band; brush to list points.', tikz: { aspect: 1 }, component: Gof },
  { id: 'fit-resid-diag', topic: 'fit', title: 'Residual diagnostics', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.helpers.plotter.plot_time_wise_residuals', audit: ['F11', 'B2'] },
    description: 'Histogram with KDE, normal Q-Q, autocorrelation and cumulative residuals, for all targets or the selected one.', tikz: { aspect: 0.7, columns: 2 }, component: ResidDiag },
  { id: 'fit-resid-time', topic: 'fit', title: 'Residuals by time point', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.helpers.plotter.plot_time_wise_residuals', audit: ['F11', 'B2'] },
    description: 'Bias, variance and mean |residual| across targets at each time point.', tikz: { aspect: 0.55 }, component: ResidTime },
  { id: 'fit-resid-target', topic: 'fit', title: 'Residuals by target', requires: FIT, minSchema: '1.0',
    source: { fn: null, audit: ['B2'] },
    description: 'Signed residual sum, RMSE or MAE per target, sorted.', tikz: { rowMm: 4 }, component: ResidTarget },
  { id: 'fit-heatmap', topic: 'fit', title: 'Target × time heatmap', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.helpers.plotter.plot_heatmap_abs_residuals', audit: ['F3', 'B2'] },
    description: 'Signed residual (diverging, centred at 0), observed or estimated value for every target and time point in minutes; missing values are empty cells.', tikz: { rowMm: 3.8 }, component: Heatmap },
  { id: 'fit-target-metrics', topic: 'fit', title: 'R², RMSE and MAE per target', requires: FIT, minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.metrics.fit_metrics (per target)', audit: ['F5', 'B3'] },
    description: 'Which targets are fitted well or badly: per-target R² (1 − SS_res/SS_tot about the target mean), RMSE and MAE, worst first; TFOpt’s own R² is pooled.', tikz: { rowMm: 4, columns: 2 }, component: TargetMetrics },
  { id: 'fit-auc', topic: 'fit', title: 'Observed vs estimated AUC', requires: [{ table: 'fit_quality', columns: ['mrna', 'complete_fit_curve', 'observed_auc', 'estimated_auc'] }], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.figures (fit_quality AUC scatter)', audit: ['F19'] },
    description: 'Observed against estimated AUC (trapezoid over minutes) per target, with y = x.', tikz: { aspect: 1 }, component: Auc },
  { id: 'fit-frechet', topic: 'fit', title: 'Curve similarity (Fréchet)', requires: [{ table: 'curve_similarity', columns: ['mrna', 'valid', 'has_missing_values', 'frechet', 'frechet_rank'] }], minSchema: '1.0',
    source: { fn: 'tfopt.fitanalysis.curves.discrete_frechet', audit: ['B3'] },
    description: 'Discrete Fréchet distance between each target’s observed and estimated curve, largest first; invalid targets flagged.', tikz: { rowMm: 4 }, component: Frechet },
]
