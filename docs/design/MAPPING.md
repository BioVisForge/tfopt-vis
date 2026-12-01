# tfopt-vis: mapping memo

tfopt-vis is the architectural twin of kinopt-vis: same framework, structure, UI, layout, engineering, tests, CI,
exports (TikZ included) and release setup. Only the data logic and the plots are TFOpt's. This memo maps kinopt-vis
onto TFOpt's run bundle; the plotting audit (`PLOT_AUDIT.md`) lists every plot and its panel. The engineering-parity
checklist (§8) and the coverage table of the audit are kept current in every PR.

Sources (read only):

| Source | Ref | Used for |
|---|---|---|
| kinopt-vis | tag `v0.2.0` = `009701578ec581e30473f118dccf7177077bff9d` (its latest release; not its later commits or uncommitted work) | the app, copied and renamed (`NOTICE`) |
| TFOpt | tag `v0.2.0` = `c24d5cbd0d8ecb62afb27047065508925328440e` (the release that produced the 0.2.0 reference run; `tfopt==0.2.0` on PyPI) | contract `contracts/tfopt/1.0/`, `docs/Documentation/bundle.md`, `tfopt/processing/tfseries.py`, `tfopt/local/objfn/minfn.py`, `tfopt/fitanalysis/{regulatory,networks,curves,metrics}.py`, `tfopt/bundle/build.py`, `tfopt/examples` |
| phoskintime-vis | (common ancestor) | reference only |

No earlier tfopt-vis `MAPPING.md` or `BUNDLE_REQUIREMENTS.md` exists (the scaffold had a roadmap only), so there is
nothing to reconcile; this memo is written against TFOpt's actual contract.

The 0.2.0 reference bundle (`~/Documents/pipeline-inputs/tfopt/0.2.0/`) contains unpublished inputs. It may be opened
locally for manual checks; it is never committed, copied or used as a fixture.

---

## 1. What comes from kinopt-vis

Classes: **G** = generic, taken over with the mechanical rename (`kinopt` → `tfopt`, `KinOpt` → `TFOpt`, CSS/storage
prefix `kov` → `tov`); **A** = adapted for TFOpt (kinase → TF, site → target mRNA where the meaning requires, and
TFOpt's tables); **X** = KinOpt-only, left out. `NOTICE` lists every file with its status against kinopt-vis
`v0.2.0` (`scripts/make-notice.sh <kinopt-vis clone> v0.2.0`).

| Part | Class | Notes |
|---|---|---|
| `main.ts`, `App.svelte`, `app.css`, `ui/{TopBar,Sidebar,SectionView,Help,Opener,CommandPalette,RawRows,Inspector}`, `palette.ts`, `panelState.ts`, `renderQueue.ts` | G | Wording; the palette lists target mRNAs and TFs. Fix: the top bar's toggles set `aria-controls` only when the sidebar / inspector exist (axe critical before a bundle opens, also in kinopt-vis). |
| `ui/ContextBar` | A | site / kinase → **target mRNA** (a single id, input3 GeneID) / **TF**. No protein selector (kinopt-vis needed it for the control DAG, which TFOpt has no counterpart of). |
| `ui/state.svelte.ts` | A | TFOpt sections (§3), route params `target`, `tf`. |
| `ui/Overview`, `derive/overview.ts` | A | TFOpt manifest and tables; adds the TF-level series sources (protein / mrna / first_site) and the parameter-vector checks (§5). |
| `sources/*`, `contracts/{index,version,tables}.ts`, `adapters/{index,types}.ts`, `io/*`, `workers/*`, `perf/*` | G | Same flow and rules (§5). |
| `contracts/adapters/v1.ts`, `model/types.ts` | A | `producer.tfopt_version`; contract `1.0`, not provisional. |
| `model/bundle.ts` | G | sha256, sizes, table contract (dtypes, nullability) before opening; missing items `table <name>` as TFOpt writes them. |
| `panels/{PanelCard,Loading,availability,types,registry,shared/*}`, `plot/*`, `export/*`, `tikz/*`, `transforms/*` | G | Unchanged apart from names. `panels/common.ts` A: target / TF helpers. |
| `panels/<section>/*` | A | Rebuilt for TFOpt's tables, reusing the kinopt-vis component of the same data shape (§3). |
| `derive/{sites,starts,compare,graph}.ts`, `compare/report.ts`, `ui/{Compare,WhatIf}.svelte` | A | TFOpt's tables and labels. |
| `resim/*` | A (rewritten) | TFOpt's model and analyses (§4). |
| `panels/network/Dag`, `derive` control-DAG code, KinOpt's `target_fragility`, `observed_vs_reconstructed`, `knockout_matrix`, `control_dag` panels | X | TFOpt has no such tables or figures. The knockout matrix is rebuilt from `knockout_effects`. |
| build (`vite.config.ts`, two builds), `svelte.config.js`, `tsconfig.json`, `eslint.config.js`, `playwright.config.ts`, `vitest.*.config.ts`, `.nvmrc` | G | Same scripts and pinned versions; no new dependency. |
| `scripts/{build-validators,check-release,check-tikz,pdf-facts,copy-demo,sync-contract,make-notice}` | G/A | Paths and names; `make-notice.sh` now compares with kinopt-vis. |
| CI (`ci.yml`), `publish.yml`, `dependabot.yml` | G | Same jobs (§5.5). |
| tests (`unit`, `parity`, `e2e`, `tikz`, `fixtures`, `reference`) | A | TFOpt fixtures and references (§5). |
| docs (`README`, `docs/user-guide.md`, `docs/bundle.md`, `docs/tikz-export.md`, `docs/design/*`) | A | TFOpt wording, the TFOpt run-bundle reference. |

## 2. Every TFOpt table → panels

All 28 tables, `resim/tf_series`, `resim/model.json`, `arrays/multistart_params.npy` and the provenance files have a
view. Every panel also has "View data" (the plotted rows) and CSV export.

| Table | Panels |
|---|---|
| `edge_weights` (core) | `w-alpha-matrix`, `w-alpha-target`, `w-vertex`, `w-dist`, `in-degree`; context bar; engine |
| `regulator_weights` (core) | `w-beta`, `w-dist`, `act-series`, `in-availability`; context bar; engine |
| `observed`, `estimated`, `residuals` (core) | `fit-*`, `ctl-decomposition`, `in-range`, `in-availability`; engine (fit, objective) |
| `multistart` (core) | `ms-rank`, `ms-kkt`, `ms-spread`, Overview |
| `metrics` (core) | Overview tiles and sheet; `diag-objective` |
| `multistart_parameters`, `arrays/multistart_params.npy` | `ms-spread`, `ms-beta-split`, `ms-dominance`, `diag-objective`; what-if "load start i"; the loader checks the array equals the table (§5) |
| `convergence` | `ms-rank`, `ms-convergence`, `ms-kkt` |
| `constraint_checks`, `kkt_conditions`, `kkt_multipliers` | `diag-constraints`, `diag-kkt`, `diag-kkt-mult` |
| `prediction_check` | `diag-negative`, Overview |
| `reconstruction` | `diag-reconstruction`, Overview |
| `tf_activity` | `act-lines`, `act-heatmap` |
| `contributions` | `ctl-decomposition` |
| `regulatory_effect_summary` | `act-summary` |
| `protein_phosphosite_components` | `act-components` |
| `target_dominant_regulators` | `ctl-dominance`, `ctl-dominance-dist` |
| `regulatory_load` | `ctl-load`, `ctl-breadth-load`, `ctl-pressure-load`, `ctl-act-supp` |
| `knockout_effects` | `ko-dist`, `ko-top`, `ko-matrix`, `ko-target`, `ko-sensitivity` |
| `edge_contributions` | `ctl-edge` |
| `beta_bound_pressure` | `w-bound-pressure` |
| `alpha_summary` | `w-alpha-target` (Σα, zero α), `w-vertex` |
| `fit_quality` | `fit-target-metrics`, `fit-auc` |
| `network_edges`, `network_nodes` | `net-graph`, `net-degree` |
| `curve_similarity` | `fit-frechet` |
| `resim/tf_series`, `resim/model.json` | `act-series`, `act-alignment`; engine; Overview "Model" card |
| `provenance/inputs/*.csv` | `act-alignment` (input1 on the MS grid), `in-degree` (input4: excluded edges), `in-availability` |
| `provenance/run_config.json`, `config_resolved.json`, `diagnostics.json`, `logs/*`, workbook | Overview provenance (config, log viewer, inputs with sha256); `diag-objective` (diagnostics) ; workbook: download only (xlsx needs a new dependency; every sheet is a table) |

Tables a newer 1.x bundle adds are listed under Diagnostics → "Other tables" (`diag-other`).

## 3. Sections and panels

Navigation by scientific question (sidebar, palette, URL `#/<section>/<panel>?target=<mRNA>&tf=<TF>`). Component basis:
the kinopt-vis panel of the same data shape (R reuse, A adapt, N new from the same plot wrappers).

| # | Section (`id`) | Panels (kinopt-vis basis) |
|---|---|---|
| 1 | Overview (`overview`) | identity, verification, tiles, model card, counts, sources, warnings, provenance |
| 2 | Inputs & coverage (`inputs`) | `in-degree` (A `in-degree`, + excluded input4 edges), `in-availability` (A `in-availability`: protein / sites / mRNA per TF and observed gaps), `in-range` (R `in-range`) |
| 3 | Fit quality (`fit`) | `fit-target` (A `fit-site`), `fit-gof` (A `fit-gof`, TFOpt's band rule), `fit-resid-diag` (R), `fit-resid-time` (R), `fit-resid-target` (A `fit-resid-site`), `fit-heatmap` (A), `fit-target-metrics` (A `fit-site-metrics`), `fit-auc` (A `fit-obs-vs-rec` scatter), `fit-frechet` (R) |
| 4 | TF activities (`activity`) | `act-lines` (R), `act-heatmap` (R), `act-series` (A `act-series`: X by source, S_is, β-weighted terms), `act-alignment` (N: MS grid vs RNA times), `act-summary` (A), `act-components` (A `act-site-detail`) |
| 5 | α / β weights (`weights`) | `w-alpha-matrix` (R), `w-alpha-target` (A `w-alpha-site`), `w-vertex` (R), `w-beta` (A, source labels), `w-dist` (R), `w-bound-pressure` (A) |
| 6 | Contributions & knockouts (`control`) | `ctl-decomposition` (R), `ctl-edge` (A `ctl-edge-load`, windows), `ctl-dominance` (A, three windows), `ctl-dominance-dist` (A `ctl-fragility-dist`), `ctl-load` (R `ctl-load`), `ctl-breadth-load` (R), `ctl-pressure-load` (R), `ctl-act-supp` (N), `ko-dist` (R), `ko-top` (A), `ko-matrix` (A, from `knockout_effects`), `ko-target` (A `ko-site`), `ko-sensitivity` (N bar) |
| 7 | Network (`network`) | `net-graph` (A `net-alpha`, modes contribution / knockout / α), `net-degree` (R) |
| 8 | Starts & identifiability (`starts`) | `ms-rank` (R), `ms-convergence` (R), `ms-spread` (R), `ms-beta-split` (N), `ms-dominance` (R), `ms-kkt` (A: four conditions per start) |
| 9 | Diagnostics (`diag`) | `diag-objective` (N), `diag-constraints` (R), `diag-kkt` (R), `diag-kkt-mult` (R), `diag-reconstruction` (A, + viewer's recomputation), `diag-negative` (A), `diag-other` (R) |
| 10 | Compare (`compare`) | A: kinopt-vis Compare with TFOpt quantities |
| 11 | What-if (`whatif`) | A: kinopt-vis What-if with TFOpt's edits (§4.3) |

Context bar: target mRNA and TF. Panels with a selection follow it; clicking a cell, bar or node sets it.

## 4. The model in the browser (`src/lib/resim`)

### 4.1 Equations (TFOpt 0.2.0)

- Base series (`tfopt/processing/tfseries.py`, `tf_protein_source = protein_then_mrna`): X_i = the TF's input1 protein
  row, else its input3 mRNA (logged); S_is = the TF's own input1 sites. The source is the Beta sheet's `Source` column
  (`regulator_weights.source`: `protein`, `mrna`, `first_site` for the legacy setting, `site` for a site).
- Time alignment (`ms_alignment = by_time`): input1 is on the MS grid, input3 on the RNA grid; an input1 series is
  taken at the RNA times by copying the value where the MS grid has the time, otherwise by PCHIP over the full MS grid
  (`scipy.interpolate.PchipInterpolator`). `legacy_position` takes the last len(RNA) columns. The aligned series are
  `resim/tf_series` (one row per component and RNA time; `source` null when the component has no series).
- A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t) (`bundle/build.py` `_signal_tables`; `regulatory.analyze`): a component
  without a series is allowed only with β = 0, otherwise A_i is null.
- c_ji(t) = α_ji·A_i(t), 0 for α = 0, null when A_i is null; prediction y_j(t) = transform(Σ_i c_ji(t)), transform ∈
  {clip = max(0, x), none, softplus = log(1 + e^x)} (`resim/model.json`, `minfn.apply_prediction_transform`).
- Conventions: α ∈ [0, 1], Σ_i α_ji = 1 per target; β ∈ [lower, upper] (config, default −4, 4), Σ β = 1 per TF.
  Parameter order: per target in Observed order one α slot per TF padded to the widest target, then β per TF (TF-level,
  then sites); `manifest.parameter_order_sha256` = sha256 of those labels.
- Objective (`minfn.objective_`): mean over targets × RNA times of loss(observed − prediction), loss_type 0–6 (0 and
  5–6 squared error, 1 absolute, 2 pseudo-Huber, 3 Cauchy, 4 arctan); + λ1·Σ|β| + λ2·Σβ² (5) or λ1·Σβ² (6),
  λ1 = λ2 = 1e-6.
- Analyses (`regulatory.analyze`, fixed parameters): AUC = trapezoid over **minutes** (not normalised, unlike
  KinOpt); windows by index (first 3 early, last 3 late, the rest middle); dominant TF = largest integrated
  |contribution| share; knockout of TF i from target j = transform(Σ of the other rows), α not renormalised
  (`renormalize_alpha` false in the bundle); ΔAUC = AUC(baseline − knockout); Δpeak = max baseline − max knockout;
  peak effect = max |baseline − knockout|. Network (`networks.build_network`, contribution mode): sign of the signed
  contribution AUC, weight |signed AUC| else |α|. Fréchet (`curves.discrete_frechet`) on time normalised to [0, 1].
  Fit metrics (`metrics.fit_metrics`): SSE, MSE, RMSE, MAE, MAPE (|observed| > 1e-8), R² (sklearn `r2_score`).

### 4.2 Parity with TFOpt's own tables (unchanged weights)

`tests/parity/engine.test.ts` recomputes from each committed fixture (four runs) and compares, per table, every
numeric column at |Δ| ≤ 1e-12·max(1, |x|), discrete columns (names, flags, ranks, counts) and nulls exactly:

| Table | Compared |
|---|---|
| `tf_activity` | `activity` |
| `contributions` | `contribution` |
| `estimated` | `value` (the run's transform) |
| `prediction_check` | `min_prediction`, `negative_points`, `negative` |
| `regulatory_effect_summary`, `protein_phosphosite_components` | all columns |
| `edge_contributions`, `knockout_effects`, `target_dominant_regulators`, `regulatory_load` | all columns, order |
| `beta_bound_pressure`, `alpha_summary`, `fit_quality`, `curve_similarity` | all columns |
| `network_edges`, `network_nodes` | all columns |
| `multistart.objective` | the objective recomputed from each start's parameters (`multistart_parameters`) |
| `metrics` | SSE, MSE, RMSE, MAE, MAPE, R² from observed and the recomputed prediction |
| `resim/tf_series` | the PCHIP alignment of `provenance/inputs/input1.csv` (`act-alignment`) |

Sums follow NumPy's order (pairwise summation, `src/lib/resim/numpy.ts`), so most values agree bit for bit.

### 4.3 What-if and its reference

Edits: α of a target (renormalise the others to Σ = 1, or keep and flag Σ ≠ 1; α outside [0, 1] flagged); β of a TF
(Σβ = 1 option, bounds flagged); knock out a TF from one target (TFOpt's `remove_regulator`) or from every target;
inhibit a TF ×f; load start *i*; switch the transform. Outputs: modified vs baseline curves with the difference
shaded, ΔAUC / Δpeak per target, dominant TF per window, fit (SSE, RMSE, R²) and objective (data + regulariser),
constraint flags, changed rows as CSV, the scenario in the URL.

`tests/reference/compute_reference.py` runs TFOpt 0.2.0's **own** functions (`regulatory.analyze` on a workbook with
the edited α / β, `remove_regulator`, `curve_similarity`, `fit_metrics`, `minfn.objective_`) on the fixture inputs for
a fixed list of scenarios and writes `tests/reference/scenarios.json` (committed); `tests/parity/whatif.test.ts`
compares the engine with it at 1e-12. The fixtures job recomputes the reference with the pinned TFOpt and fails on
any difference.

## 5. Loading, tests and CI

### 5.1 Loader rules (as kinopt-vis)

Manifest against the vendored schema (precompiled ajv; hard refusal); unsupported major (hard refusal); core tables
present (hard refusal); then every listed file present with its sha256 and size, and every table's Parquet types
and nulls against `tables.json` (from the Parquet metadata, without decoding). Any of these integrity problems refuses
the bundle with an **Open unverified** action: a red banner stays on every screen and every export is marked
`UNVERIFIED`. Unlisted files and non-core tables absent without a reason in `manifest.missing` only warn. Null means
missing, never 0 (numeric nulls are NaN with a validity mask; booleans and strings stay null). Added for TFOpt:
`manifest.parameter_order_sha256` and `arrays/multistart_params.npy` are checked against the tables (Overview
warnings).

### 5.2 Fixtures

`tests/fixtures/make_fixtures.py` runs the released TFOpt on its synthetic example (`write_example`, seeded random
numbers) with paths relative to a fresh temporary folder (no user path enters a bundle): `synthetic` (as shipped:
clip, loss 0), `synthetic-none`, `synthetic-softplus`, `synthetic-l2` (loss 5); and 13 broken variants of `synthetic`
(tampered, missing listed file, unlisted file, schema 2.0, schema as a number, core missing, non-core missing with and
without a reason, newer minor, wrong dtype, null in a non-nullable column, nulls, parameter array mismatch).
`tests/fixtures/SOURCE.md` records the producer. CI job **Fixtures match pinned TFOpt** regenerates them with
`tfopt==0.2.0` and compares content (`compare_fixtures.py`), and recomputes the what-if reference.

### 5.3 Tests

Unit (vitest, node): loader and contract cases (every variant), npy, sha256, transforms, KDE, quantiles, registry
(every panel's requirements exist in the contract; every table has a panel), parameter order, overview facts, export
and TikZ snapshots, network layout, compare alignment, what-if. Parity (§4.2, §4.3). End to end (Playwright, Chromium
and Firefox, the single file from `file://`): zip and folder, every section and panel renders or states why not, no
network request, no console error, axe (WCAG 2 A/AA) on every section in light and dark, context and deep links,
refusals and Open unverified, exports (PNG, SVG, PDF, CSV, TikZ), compare, what-if, the Pages build. TikZ: every
panel's export compiles with pdflatex and lualatex and its probe points land at their coordinates.

### 5.4 CI jobs (required-check names)

`Lint and type check`, `Unit and parity tests`, `Build (single file + pages)`, `End-to-end (Chromium + Firefox, file://)`,
`TikZ export compiles (pdflatex + lualatex)`, `Fixtures match pinned TFOpt`. Single-file budget 2.5 MB.

### 5.5 Release

`publish.yml` on a `v*` tag: release gate (`scripts/check-release.mjs`: versions, changelog, notes, contract from a
TFOpt release tag), tests, single file, GitHub release (`tfopt-vis-<version>.html`, `SHA256SUMS`, notes), Pages demo
(the synthetic bundles). Zenodo archives the release.

## 6. PR plan

1. Architecture (#3, merged).
2. Loader, contract and fixtures; this memo and the plotting audit (#10).
3. Engine and parity (`resim/`, `tests/parity`, `tests/reference`) (#11).
4. Inputs, fit, diagnostics (#12).
5. TF activities, α / β weights (#13).
6. Contributions & knockouts, network, starts & identifiability (#14).
7. Compare and what-if (#15).
8. Docs and the Pages demo; release v0.1.0 (#15, with step 7).

## 7. Decisions

1. Fixtures, variants and references are generated by the released TFOpt on its synthetic example only, committed,
   and regenerated by CI.
2. Loader policy as kinopt-vis (decision 3 there), unchanged.
3. No new dependency: PCHIP, the eigen-decomposition of `ms-beta-split`, the network layout and CSV parsing are small
   pure functions.
4. The xlsx workbook stays download-only.

## 8. Engineering parity with kinopt-vis (checklist)

Every cross-cutting feature of kinopt-vis v0.2.0, implemented the same way. Status: **planned** → **done (PR #n)**.

| # | Feature | kinopt-vis implementation | tfopt-vis status |
|---|---|---|---|
| 1 | Panel registry with availability from bundle contents | `panels/registry.ts`, `types.ts`, `availability.ts` | done (PR #3); 52 panels (PR #12, #13, #14) |
| 2 | Panel card: title, ⋯ menu, View data, deep link, notes, loading | `panels/PanelCard.svelte`, `Loading.svelte`, `ui/RawRows.svelte` | done (PR #3) |
| 3 | Sections by scientific question | `ui/state.svelte.ts`, `Sidebar`, `SectionView` | done (PR #3): 11 sections |
| 4 | Global context bar and URL hash | `ui/ContextBar.svelte` | done (PR #3): target mRNA / TF |
| 5 | Inspector | `ui/Inspector.svelte` | done (PR #3) |
| 6 | Command palette | `ui/CommandPalette.svelte` | done (PR #3) |
| 7 | Help and shortcuts | `ui/Help.svelte` | done (PR #3) |
| 8 | Theming, density, tokens | `app.css`, state | done (PR #3) |
| 9 | Colour system (Okabe–Ito, viridis, RdBu) | `ui/palette.ts` | done (PR #3) |
| 10 | Bundled font, no font request | `assets/fonts`, `export/fonts.ts` | done (PR #3) |
| 11 | Open folder / zip / drop / several bundles | `ui/Opener.svelte`, `sources/*` | done (PR #3) |
| 12 | Precompiled manifest validation (no eval) | `scripts/build-validators.mjs` | done (PR #3) |
| 13 | sha256, sizes and table contract before opening; Open unverified | `model/bundle.ts` | done (PR #3), tested (PR #10) |
| 14 | Parquet in a worker, null never 0 | `io/parquet.ts`, `workers/*` | done (PR #3), tested (PR #10) |
| 15 | `.npy` reader | `io/npy.ts` | done (PR #3); array checked against its table (PR #10) |
| 16 | Render queue, prefetch | `ui/renderQueue.ts` | done (PR #3) |
| 17 | Fast canvas layers | `plot/fast/*` | done (PR #3), used by panels |
| 18 | Pan/zoom, export current view | `plot/zoom/*` | done (PR #3), used by panels |
| 19 | Exports PNG / SVG / PDF / CSV / TikZ, export all | `export/*`, `tikz/*` | done (PR #3) |
| 20 | Export provenance, UNVERIFIED mark | `export/formats.ts`, `compose.ts` | done (PR #3) |
| 21 | Run comparison | `ui/Compare.svelte`, `derive/compare.ts` | done (PR #15): runs, config diff, metrics, checks, objectives, α/β A vs B, fits with overlays, knockouts; CSV and HTML report |
| 22 | Accessibility (axe on every section, light + dark) | `tests/e2e/ui.spec.ts` | done (PR #3, #12): every section incl. Compare and What-if, Chromium and Firefox |
| 23 | Perf spans | `perf/spans.ts` | done (PR #3) |
| 24 | Single-file build, CSP, 2.5 MB budget | `vite.config.ts`, `index.html` | done (PR #3): 1.22 MB |
| 25 | Pages build with demo bundles | `scripts/copy-demo.mjs`, `publish.yml` | build (PR #10), e2e (PR #15); deploy on release |
| 26 | Unit and parity tests | `tests/unit`, `tests/parity`, `tests/reference` | unit (PR #3, #4); parity planned |
| 27 | E2E Chromium + Firefox, file://, no network | `tests/e2e` | done (PR #3, #4) |
| 28 | Lint, type check | `eslint.config.js`, `svelte-check` | done (PR #3) |
| 29 | CI jobs + fixtures job | `.github/workflows/ci.yml` | done (PR #3); fixtures job PR #10 |
| 30 | What-if in the browser | `resim/*`, `ui/WhatIf.svelte` | done (PR #11, #15): α/β edits, TF knockouts (one target or all), inhibition, other starts, transforms; objective with regulariser; scenario in the URL |
| 31 | TikZ compile check of every panel | `tests/e2e/tikz.spec.ts`, `scripts/check-tikz.mjs` | done (PR #14): every panel of three fixtures at every target |
| 32 | Release workflow, NOTICE, CITATION, Zenodo | `publish.yml`, `scripts/check-release.mjs` | done (PR #3); release planned |
