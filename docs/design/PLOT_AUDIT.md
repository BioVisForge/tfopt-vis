# Plotting audit

The counterpart of kinopt-vis's `docs/design/PLOT_AUDIT.md`. Mapped onto sections and panels in `MAPPING.md` §3;
the status of every panel is tracked in the coverage table at the end (§C) and updated in every PR.

Source (read only, with `git show v0.2.0:…` / `git grep … v0.2.0`): TFOpt tag **`v0.2.0` = `c24d5cb`**, the release
that produced the 0.2.0 reference run and the contract vendored in `contracts/tfopt/1.0/`.

Verdicts: **keep** (redraw as it was), **adapt** (same question, better encoding or a bug fixed), **replace** (another
chart answers the question better), **drop** (with the reason). Every kept, adapted or replacing plot has a panel id.

When TFOpt draws (`tfopt/api.py`): `plots=True` → P1–P3; `plots=True` **and** `fit_analysis=True` → F1–F11;
`report=True` → P4–P5; F12–F22 only from the CLI (`tfopt figures`, `tfopt network`); D1–D2 only from `tfopt diagram`.
The GUI draws no chart. The bundle holds no images: every panel is redrawn from tables. TFOpt's plots take the time
axis from column names (`x1…xT`) in several places; the viewer always plots minutes from the data.

## A. Existing plots

### A.1 Package (`tfopt/local`, `tfopt/api.py`)

| Id | Source | What it shows | Data → bundle | Verdict | Panel |
|---|---|---|---|---|---|
| P1 | `local/exporter/plotout.py:14` `plot_estimated_vs_observed` (matplotlib) | Per target: observed (black squares) and estimated (red); each regulating TF's base series dotted; left panel the first 5 points, right all, ticks `[3:]` | observed, estimated, resim/tf_series | **adapt**: one panel per target with a residual strip, linear / symlog time instead of the fixed first-5 split; the TF series move to their own panels (they are on another scale and unweighted) | `fit-target` |
| P2 | `plotout.py:94` (Plotly part) | Interactive version of P1 | same | **adapt** into `fit-target` (pan/zoom, hover) | `fit-target` |
| P3 | `plotout.py:138` `plot_multistart_summary_runtime_overlay` | Objective vs rank, colour = runtime, infeasible starts faded; two scatters with separate colour norms (colorbar describes only one), feasibility hard-coded at 1e-8, `accepted` ignored | multistart, convergence | **adapt**: rank plot coloured by status (accepted / converged not accepted / not converged), runtime as an optional colour on one scale, selected start ringed, log or linear y | `ms-rank` |
| P4 | `local/utils/iodata.py:178` `create_report` | report.html: every PNG and every workbook sheet | — | **replace** by the viewer itself (every panel, every table under "View data") | — |
| P5 | `local/exporter/latexit.py:5` | LaTeX tables + `\includegraphics` | — | **replace** by the TikZ/PGFPlots export of every panel | (export) |

### A.2 Fit analysis (`tfopt/fitanalysis`)

| Id | Source | What it shows | Data → bundle | Verdict | Panel |
|---|---|---|---|---|---|
| F1 | `fitanalysis/helpers/plotter.py:46` `plot_alpha_distribution` | Per target, α on a 1-D strip, one marker per TF (legend colours do not match the points) | edge_weights | **replace**: per-target α composition across its TFs (stacked, sums to 1), and the target × TF grid | `w-alpha-target`, `w-alpha-matrix` |
| F2 | `plotter.py:101` `plot_beta_barplots` | Per TF, β bars (TF-level row relabelled β₀) | regulator_weights | **adapt**: signed β per TF component, the TF-level term labelled by its **source** (protein or mRNA, the Beta sheet's Source column), bounds marked, at-bound flagged; all TFs or the selected one | `w-beta` |
| F3 | `plotter.py:136` `plot_heatmap_abs_residuals` | \|residual\| heatmap, x labels hard-coded `x1…x9` | residuals | **adapt**: signed residuals, diverging RdBu centred at 0, columns in minutes from the data, nulls empty; metric toggle observed / estimated / residual | `fit-heatmap` |
| F4 | `plotter.py:158` `plot_goodness_of_fit` | Observed vs estimated with y = x ± 1.96 / 2.576 · SD(estimated − observed); outlier labels paired wrongly (`zip` of the first gene's points with every gene name) | observed, estimated | **adapt**: the same bands (TFOpt's rule: SD of the residuals), labels computed per point correctly, selected target highlighted, brush to list points | `fit-gof` |
| F5 | `plotter.py:228` `plot_kld` | KL(obs ‖ est) per target, columns hard-coded `x1:x9`, threshold 0.03 | observed, estimated | **drop**: KL needs non-negative series summing to > 0 (with `prediction_transform = "none"` predictions can be negative), and the column slice drops time points. Replaced by R² / RMSE per target and the Fréchet distance | `fit-target-metrics`, `fit-frechet` |
| F6 | `plotter.py:259` `plot_pca` | PCA of Estimated, KMeans k = 3 without a seed | estimated | **drop**: not reproducible (unseeded KMeans), fails below 3 targets, and clusters of predictions answer no question about the fit. Shape similarity is covered by `fit-frechet` and the heatmap | — |
| F7 | `plotter.py:290` `plot_boxplot_alpha` | One box of all α | edge_weights | **replace** (pooled box hides the simplex): `w-dist` (α ECDF + strip, 0 and 1 marked) | `w-dist` |
| F8 | `plotter.py:304` `plot_boxplot_beta` | One box of all β incl. β₀ | regulator_weights | **replace**: `w-dist` with TF-level and site β separated, bounds marked | `w-dist` |
| F9 | `plotter.py:318` `plot_cdf_alpha` | ECDF of α | edge_weights | **adapt** into `w-dist` | `w-dist` |
| F10 | `plotter.py:330` `plot_cdf_beta` | ECDF of β | regulator_weights | **adapt** into `w-dist` (TF-level vs sites) | `w-dist` |
| F11 | `plotter.py:342` `plot_time_wise_residuals` | Residual line per target over `x1…xT`, highlight rule mixes signed and absolute values, legend disabled | residuals | **adapt**: residuals vs minutes per target (selected highlighted) in the residual diagnostics, plus bias / variance / MAE per time point | `fit-resid-diag`, `fit-resid-time` |
| F12 | `fitanalysis/figures.py:48` | Top 25 TFs by `total_load_auc_abs` | regulatory_load | **keep** (top 25, horizontal; incomplete TFs listed, not dropped silently) | `ctl-load` |
| F13 | `figures.py:49` | Breadth (`n_targets`) vs total load, top TFs labelled | regulatory_load | **keep** | `ctl-breadth-load` |
| F14 | `figures.py:49` | `frac_beta_at_bound` vs total load | regulatory_load | **keep** | `ctl-pressure-load` |
| F15 | `figures.py:58` | Histogram (20 bins) of `dominant_overall_share` | target_dominant_regulators | **keep** (20 bins), plus the per-window grid with the dominant TF named | `ctl-dominance-dist`, `ctl-dominance` |
| F16 | `figures.py:62` | Top targets by max `peak_effect` over TFs | knockout_effects | **keep** (top 25) | `ko-sensitivity` |
| F17 | `figures.py:64` | Histogram (25 bins) of `delta_auc`, rule at 0 | knockout_effects | **keep** (25 bins; sign note: ΔAUC = baseline − knockout, positive = the TF raises the target) | `ko-dist` |
| F18 | `figures.py:68` | Activating (green) and suppressing (red) AUC per TF | regulatory_load | **keep** (diverging bars, the table's order = by load) | `ctl-act-supp` |
| F19 | `figures.py:75` | Observed AUC vs estimated AUC, y = x | fit_quality | **keep** | `fit-auc` |
| F20, F21 | `figures.py:83` + `networks.py:8` | Bipartite TF → mRNA graph, edge colour by sign of contribution (F20) or ΔAUC (F21); widths computed but not drawn | network_edges, network_nodes, knockout_effects | **adapt**: one graph, mode contribution / knockout / α (as `build_network`), widths drawn (`1 + 5·weight/max`), node size `12 + 2·log1p(degree)`, filters (min α, TF, target, sign) | `net-graph` |
| F22 | `networks.py:30` `render_gravis` | Interactive gravis graph (`tfopt network`) | same | **adapt** into `net-graph` (no gravis: drawn with the plot marks, deterministic layout) | `net-graph` |

### A.3 Diagrams and GUI

| Id | Source | Verdict | Panel |
|---|---|---|---|
| D1, D2 | `analysis/diagrams.py:45/118` (Graphviz model schematics; "max(0, …)" hard-coded whatever the transform) | **replace** by the model equation, the run's transform and the constraints from `resim/model.json` and the manifest config, shown in the Overview "Model" card and the Inspector | Overview |
| D3 | `app/static/app.js` (no charts: stat tiles, status badges, tables of metrics, convergence, constraint checks, α, β, TF sources, KKT, prediction check) | **keep** as Overview tiles and data views | Overview, `diag-*`, `ms-convergence` |

### A.4 Notebooks and docs

| Id | Notebook | Verdict | Panel |
|---|---|---|---|
| N1 | 07 observed vs predicted of target 0 (toy problem in memory, x = sample index) | covered by `fit-target` (minutes, every target) | `fit-target` |
| N2 | 09 runs the toy pipeline with plots on (P1–P5, F1–F11 written, none shown) | covered by the panels above | — |
| — | 00–06, 08, 10: no plotting calls (tables only) | — | — |
| — | `docs/assets/brand/*`: artwork, no run data | **drop** | — |

## B. Plots a TFOpt analysis needs (new)

| Id | Question it answers | Bundle table(s) | Panel | Section |
|---|---|---|---|---|
| B1 | How well is each target fitted, and where in time does it miss? | observed, estimated, residuals | `fit-target` | fit |
| B2 | Are residuals structured (bias over time, autocorrelation, heavy tails)? Histogram + KDE, normal Q-Q, ACF with Bartlett band, cumulative residuals; pooled or per target | observed, estimated | `fit-resid-diag`, `fit-resid-time`, `fit-resid-target`, `fit-heatmap` | fit |
| B3 | Which targets are fitted well? R² per target (1 − SS_res/SS_tot; TFOpt's R² is pooled, `fit_metrics` → sklearn `r2_score`), RMSE, MAE, Fréchet | observed, estimated, fit_quality, curve_similarity | `fit-target-metrics` | fit |
| B4 | What is each TF's activity A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t)? All TFs, selected highlighted; TF × time grid | tf_activity (recomputed and checked, §4 of MAPPING) | `act-lines`, `act-heatmap` | activity |
| B5 | Which base series does each TF use (the Beta sheet's Source column: protein row or mRNA fallback), and what do its terms β·X and β·S look like? | regulator_weights (`source`), resim/tf_series | `act-series` | activity |
| B6 | How were input1's MS-grid series taken at the RNA times (`ms_alignment = by_time`: copied where the grid has the time, PCHIP otherwise)? Raw MS series, the RNA-time values, interpolated points marked | provenance/inputs/input1.csv, manifest config grids, resim/tf_series | `act-alignment` | activity |
| B7 | How much of a TF's activity comes from its protein / mRNA term vs its sites? | regulatory_effect_summary, protein_phosphosite_components | `act-summary`, `act-components` | activity |
| B8 | How is each target's α split over its TFs? Which α sit at 0 (or 1)? | edge_weights, alpha_summary | `w-alpha-target`, `w-alpha-matrix`, `w-vertex` | weights |
| B9 | What does each TF regulator contribute to each target over time, α_ji·A_i(t), against observed and estimated? | contributions, observed, estimated, edge_contributions | `ctl-decomposition`, `ctl-edge` | control |
| B10 | What does removing a TF from a target do (fixed parameters, no refit)? Distribution, strongest effects, TF × target matrix, per target | knockout_effects | `ko-dist`, `ko-top`, `ko-matrix`, `ko-target`, `ko-sensitivity` | control |
| B11 | Do the starts reach the same objective? | multistart, convergence | `ms-rank`, `ms-convergence` | starts |
| B12 | Which α / β are determined, which vary across near-best starts (objective within δ of the best, δ adjustable)? | multistart_parameters, multistart | `ms-spread` | starts |
| B13 | Is a β split set by the data or by the L2 term? Per TF with ≥ 2 components: curvature of the data term along the Σβ-preserving directions vs the regulariser's (2·λ2 for loss 5, 2·λ1 for loss 6), the split's distance from the minimum-norm (equal) split, and its spread over near-best starts; splits near 0.5/0.5 that only the regulariser pins down are flagged (the known TFOpt 0.2.0 finding: MYC TF-level vs S_77, 0.55/0.45 in the reference run, 0.20/0.80 in the earlier one) | multistart_parameters, regulator_weights, edge_weights, resim/tf_series, observed, manifest config (`loss_type`) | `ms-beta-split` | starts |
| B14 | Do near-best starts agree on each target's dominant TF? (computed with the engine from each start's α, β; the selected start checked against `target_dominant_regulators`) | multistart_parameters, resim/tf_series | `ms-dominance` | starts |
| B15 | Does every start satisfy the four KKT conditions (TFOpt records all four per start)? | convergence (`kkt_*`), multistart | `ms-kkt` | starts |
| B16 | Objective of a start split into data term and regulariser, recomputed in the browser and checked against `multistart.objective` and `provenance/diagnostics.json` | multistart_parameters, observed, resim/tf_series | `diag-objective` | diag |
| B17 | Does the selected solution satisfy each constraint and KKT condition? | constraint_checks, kkt_conditions, kkt_multipliers | `diag-constraints`, `diag-kkt`, `diag-kkt-mult` | diag |
| B18 | Is Estimated reproduced from the inputs, and does the viewer's own recomputation agree? | reconstruction, estimated, resim/* | `diag-reconstruction` | diag |
| B19 | Which targets have a negative summed prediction (hidden by `clip` in Estimated)? Before vs after the transform | prediction_check, contributions | `diag-negative` | diag |
| B20 | How many TFs per target, targets per TF, and which input4 edges were excluded (TF without any series)? | edge_weights, provenance/inputs/input4.csv | `in-degree` | inputs |
| B21 | Which data exist per TF (input1 protein row, input1 sites, input3 mRNA) and which did the model use? Which observed values are missing? | regulator_weights, resim/tf_series, provenance/inputs/input1.csv, input3.csv, observed | `in-availability` | inputs |
| B22 | How do two runs differ (transform, loss, seeds, versions)? Objectives and metrics, α / β A vs B, fits overlaid, knockout ΔAUC, checks, config diff | two bundles | Compare | compare |
| B23 | What if α / β change, a TF is knocked out (from one target or all), or another start's weights are used? Baseline vs modified, difference shaded, fit and objective recomputed | edge_weights, regulator_weights, resim/*, observed, multistart_parameters | What-if | whatif |

Considered and not added: KL divergence (F5); PCA / clustering of predictions (F6); pooled boxes (F7, F8);
objective landscapes (no per-iteration history in the bundle); a ternary α view (most targets have 1–3 TFs, the
stacked bar covers them all).

Limits found: none that needs a contract change. Every new plot above is computed from tables of contract 1.0 or
from files the bundle carries (`provenance/inputs/*.csv` when TFOpt copied them; the panels that need them say so when
they are absent). One reproducibility note for TFOpt (not a viewer limit): `provenance/diagnostics.json`'s `nit` differed
between two runs on the same machine while every start's `nit` in `convergence` matched (`tests/fixtures/compare_fixtures.py`).

## C. Coverage

Status: **open** → **done (PR #n)**.

| Panel | Audit ids | Status |
|---|---|---|
| `in-degree` | B20 | done (PR #12) |
| `in-availability` | B21 | done (PR #12) |
| `in-range` | — (kinopt-vis C21 counterpart) | done (PR #12) |
| `fit-target` | P1, P2, N1, B1 | done (PR #12) |
| `fit-gof` | F4 | done (PR #12) |
| `fit-resid-diag` | F11, B2 | done (PR #12) |
| `fit-resid-time` | F11, B2 | done (PR #12) |
| `fit-resid-target` | B2 | done (PR #12) |
| `fit-heatmap` | F3, B2 | done (PR #12) |
| `fit-target-metrics` | F5 (replaced), B3 | done (PR #12) |
| `fit-auc` | F19 | done (PR #12) |
| `fit-frechet` | F5 (replaced), B3 | done (PR #12) |
| `act-lines` | B4 | done (PR #13) |
| `act-heatmap` | B4 | done (PR #13) |
| `act-series` | B5 | done (PR #13) |
| `act-alignment` | B6 | done (PR #13) |
| `act-summary` | B7 | done (PR #13) |
| `act-components` | B7 | done (PR #13) |
| `w-alpha-matrix` | F1, B8 | done (PR #13) |
| `w-alpha-target` | F1, B8 | done (PR #13) |
| `w-vertex` | B8 | done (PR #13) |
| `w-beta` | F2 | done (PR #13) |
| `w-dist` | F7–F10 | done (PR #13) |
| `w-bound-pressure` | F14 (data), B8 | done (PR #13) |
| `ctl-decomposition` | B9 | done (PR #14) |
| `ctl-edge` | B9 | done (PR #14) |
| `ctl-dominance` | F15 | done (PR #14) |
| `ctl-dominance-dist` | F15 | done (PR #14) |
| `ctl-load` | F12 | done (PR #14) |
| `ctl-breadth-load` | F13 | done (PR #14) |
| `ctl-pressure-load` | F14 | done (PR #14) |
| `ctl-act-supp` | F18 | done (PR #14) |
| `ko-dist` | F17, B10 | done (PR #14) |
| `ko-top` | B10 | done (PR #14) |
| `ko-matrix` | B10 | done (PR #14) |
| `ko-target` | B10 | done (PR #14) |
| `ko-sensitivity` | F16 | done (PR #14) |
| `net-graph` | F20–F22 | done (PR #14) |
| `net-degree` | F22 (node size) | done (PR #14) |
| `ms-rank` | P3, B11 | done (PR #14) |
| `ms-convergence` | D3, B11 | done (PR #14) |
| `ms-spread` | B12 | done (PR #14) |
| `ms-beta-split` | B13 | done (PR #14) |
| `ms-dominance` | B14 | done (PR #14) |
| `ms-kkt` | B15 | done (PR #14) |
| `diag-objective` | B16 | done (PR #12) |
| `diag-constraints` | B17 | done (PR #12) |
| `diag-kkt` | B17 | done (PR #12) |
| `diag-kkt-mult` | B17 | done (PR #12) |
| `diag-reconstruction` | B18 | done (PR #12) |
| `diag-negative` | B19 | done (PR #12) |
| `diag-other` | — (tables of a newer minor) | done (PR #12) |
| Overview | D1, D2, D3 | done (PR #3, facts in PR #10) |
| Compare | B22 | done (PR #15) |
| What-if | B23 | done (PR #15) |
