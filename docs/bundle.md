# TFOpt run bundles: what tfopt-vis reads

A **run bundle** is the folder `<run>.tfopt/` or the zip `<run>.tfopt.zip` that every TFOpt run writes next to its
results (`tfopt run`, `tfopt-local`, `tfopt.api.run`; or later with `tfopt bundle <results_dir> --zip`). TFOpt's own
reference is its documentation page "Run bundle" (`docs/Documentation/bundle.md` in the TFOpt repository). This page
says what tfopt-vis does with each part.

The contract tfopt-vis validates against is vendored unchanged in [`contracts/tfopt/1.0/`](../contracts/tfopt/1.0)
(`manifest.schema.json`, `tables.json`), from TFOpt's `v0.2.0` release tag ([SOURCE.md](../contracts/tfopt/1.0/SOURCE.md)).

## Layout

```text
<run>.tfopt/
├── manifest.json                 checked first (schema, version, files with sha256 and size)
├── tables/<table>.parquet        28 tables (7 core), checked against tables.json
├── resim/tf_series.parquet       the series the model used, on the RNA grid  ─┐ the model in the browser
├── resim/model.json              equation and prediction transform            ─┘ (what-if, checks)
├── arrays/multistart_params.npy  every start's parameter vector
└── provenance/                   run_config.json, config_resolved.json, diagnostics.json, logs/, inputs/*.csv, workbook
```

tfopt-vis finds the bundle root by `manifest.json` (a folder, or the shortest path ending in `manifest.json` in a zip),
so a zip with an extra top folder opens too.

## Checks when a bundle opens

| Check | Failing it |
|---|---|
| `manifest.json` against `manifest.schema.json` (precompiled, no `eval`) | refused |
| `bundle_schema` major version supported (1.x); a newer minor opens with a notice | refused (unsupported major) |
| core tables present (`edge_weights`, `regulator_weights`, `observed`, `estimated`, `residuals`, `multistart`, `metrics`) | refused |
| every listed file present, with the manifest's sha256 and size | refused, with **Open unverified** |
| every table's Parquet column types are the contract dtypes and non-nullable columns have no null (from the Parquet metadata; nothing is decoded) | refused, with **Open unverified** |
| a file present but not listed | warning |
| a non-core table absent without a reason in `manifest.missing` | warning; its panels say why they are unavailable |
| `parameter_order_sha256` reproduced from TFOpt's parameter labels; `multistart_params.npy` equal to `multistart_parameters` | warning on the Overview |

A bundle opened unverified keeps a red banner on every screen, and every export (image footer, PDF metadata, CSV
header, TikZ comment, compare report) is marked `UNVERIFIED`.

**Null means missing, never 0.** Numeric nulls are kept as gaps (lines break, cells stay empty, CSV fields are empty);
boolean and string nulls stay null.

## What each part feeds

| Part | Used for |
|---|---|
| `edge_weights` (α), `regulator_weights` (β, with the TF-level row's `source`: protein or mRNA) | α / β weights, the context bar, the model |
| `observed`, `estimated`, `residuals` | Fit quality, decomposition, what-if fit |
| `multistart`, `convergence`, `multistart_parameters`, `arrays/multistart_params.npy` | Starts & identifiability, the objective check, what-if "another start" |
| `metrics`, `constraint_checks`, `kkt_conditions`, `kkt_multipliers`, `prediction_check`, `reconstruction` | Overview tiles, Diagnostics |
| `tf_activity`, `contributions`, `regulatory_effect_summary`, `protein_phosphosite_components` | TF activities, contributions |
| `target_dominant_regulators`, `regulatory_load`, `knockout_effects`, `edge_contributions`, `beta_bound_pressure`, `alpha_summary`, `fit_quality`, `network_edges`, `network_nodes`, `curve_similarity` | the panels redrawing TFOpt's fit-analysis figures (`docs/design/PLOT_AUDIT.md`) |
| `resim/tf_series`, `resim/model.json` | the TFOpt model in the browser: recomputation checks, what-if, identifiability |
| `provenance/inputs/input1.csv` | the time-alignment panel (input1 on the MS grid against the RNA times) |
| `provenance/inputs/input4.csv` | the TF → target edges TFOpt excluded (a TF without any series) |
| `provenance/run_config.json`, `diagnostics.json`, logs | Overview provenance; the objective's data and regulariser parts |
| `provenance/tfopt_results.xlsx` | download only (every sheet is also a table) |

TFOpt copies inputs up to 50 MB into `provenance/inputs/`; larger ones are recorded by sha256 only, and the two
panels that need them say so.

## The model tfopt-vis recomputes

TFOpt 0.2.0's model, reimplemented and parity-tested (`tests/parity`, every table within 1e-12 relative):

- TF activity A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t). X_i is the TF's input1 protein row, else its input3 mRNA
  (the Beta sheet's `Source` column); S_is are its own input1 sites. input1 (MS grid) is taken at the RNA times by
  copying the value where the grids share a time and by PCHIP interpolation otherwise (`ms_alignment = by_time`).
- Prediction of target j: transform(Σ_i α_ji·A_i(t)), transform = clip (max(0, x)), none or softplus.
- α ∈ [0, 1] with Σα = 1 per target; β ∈ [lower, upper] with Σβ = 1 per TF.
- Objective: mean over targets × RNA times of the loss of the residual (loss_type 0–6) plus, for loss 5, λ1·Σ|β| +
  λ2·Σβ² (λ1 = λ2 = 1e-6; loss 6: λ1·Σβ²).
- Analyses as `tfopt.fitanalysis.regulatory.analyze`: AUC by the trapezoid rule over minutes; windows of the first 3,
  the last 3 and the remaining RNA times; knockouts remove one TF from one target with fixed parameters (no refit),
  ΔAUC = AUC(baseline − knockout), positive when the TF raises the target.

## Making a bundle

```bash
tfopt run --config config.toml           # writes results/<results>.tfopt.zip
tfopt bundle results/ --zip              # bundle an existing results folder
tfopt bundle --check results.tfopt.zip   # TFOpt's own check (the same rules)
```

A bundle made from data that must stay private carries those inputs in `provenance/inputs/`: do not share it.
tfopt-vis reads everything in the browser tab and uploads nothing.
