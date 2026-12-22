# Changelog

All notable changes to tfopt-vis are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-12-22

Support for TFOpt 0.3.0 (bundle schema 1.1). The version now follows TFOpt's: there is no tfopt-vis 0.2.0.

### Fixed

- The objective of losses 5 and 6 for TFOpt 0.3.0 bundles. TFOpt 0.3.0 (`loss_version` 2) multiplies the β penalty by
  `penalty_scale`, the mean variance over time of the observed series; tfopt-vis 0.1.0 did not. This affects the
  Diagnostics objective, What-if and the β-split curvature. Bundles of TFOpt 0.2.0 keep the unscaled penalty. When the
  scale is not recorded the objective is shown as not available, with the reason.

### Added

- TFOpt's bundle contract 1.1, vendored unchanged from TFOpt `v0.3.0`, beside 1.0. Each bundle is checked against its own
  version.
- Gene symbols on every plot, list, note and export of a 1.1 bundle, whose tables hold UniProt accessions. An id without
  a symbol is shown as it is; ids that share a symbol are shown as "symbol (id)". Data, links and joins keep the ids, and
  CSV files have both. The context bar and the command palette search by either.
- Overview: study and condition, units and value types as declared, the network's sources, licences, hashes and storage,
  the input files as given and as read, and the list of provenance files.
- Licence limits of the network (non-commercial, no redistribution) in every figure, CSV and report export.
- Inputs & coverage: the input rows TFOpt could not map, and why excluded edges are unknown when the network is stored by
  reference.
- Network: the sign recorded in the source network (`sign_in_network` in the data), apart from the fitted sign. Weights:
  what the signs of α and β mean, as TFOpt words it.
- Compare warns when loss 5 or 6 runs have different loss versions, when the input files or the networks differ, and when only
  one run uses canonical ids.

### Changed

- Settings that are absolute paths are shown by their last part, and Compare does not count different folders as
  different settings. Different input files are named in a warning, by sha256.
- SVG exports hold the provenance line as metadata, so it is there without the footer too.
- Test fixtures written by TFOpt 0.3.0 in `tests/fixtures/v1.1`; the 0.2.0 fixtures stay as they are, for schema 1.0. The
  what-if reference is computed by TFOpt 0.3.0 on both (95 scenarios).

## [0.1.0] - 2026-12-01

The first release: tfopt-vis, the architectural twin of kinopt-vis 0.2.0 for TFOpt 0.2.0 run bundles.

### Added

- The kinopt-vis 0.2.0 architecture (see NOTICE): app shell, bundle sources (folder, zip, drag and drop), contract
  validation with precompiled validators, Parquet and `.npy` readers, panel registry, global target mRNA / TF context
  bar, inspector, command palette, theming, exports (PNG, SVG, PDF, CSV, TikZ/PGFPlots), single-file offline build,
  unit, end-to-end and TikZ tests, CI and the release workflow.
- TFOpt's bundle contract 1.0, vendored unchanged from TFOpt `v0.2.0`.
- Test fixtures written by TFOpt 0.2.0 on its synthetic example (four runs and 13 broken variants), regenerated and
  compared by the CI job "Fixtures match pinned TFOpt"; loader unit and end-to-end tests on them.
- The Overview checks `manifest.parameter_order_sha256` against TFOpt's parameter labels and
  `arrays/multistart_params.npy` against `multistart_parameters`, and lists the TF-level series per source.
- The TFOpt model in the browser (`src/lib/resim`): TF activities, contributions, predictions with the run's
  transform, TFOpt's analyses (dominance, loads, knockouts, network, Fréchet), fit metrics, objective with its
  regulariser, the PCHIP time alignment, and what-if edits; parity tests against TFOpt's own tables and against 57
  scenarios computed by TFOpt's own functions (`tests/reference`), all within 1e-12.
- Sections Inputs & coverage (3 panels), Fit quality (9) and Diagnostics (7), including the input4 edges TFOpt
  excluded, data availability per TF, TFOpt's goodness-of-fit bands, per-target R², and every start's objective
  recomputed and split into data term and β regulariser.
- Sections TF activities (6 panels) and α / β weights (6): A_i(t), the components of each TF with the source of its
  TF-level series (protein row or mRNA fallback), input1 taken at the RNA times (copied or PCHIP, recomputed and
  checked), protein vs site parts, α per target and the α = 0 pattern, signed β with bounds.
- Sections Contributions & knockouts (13 panels), Network (2) and Starts & identifiability (6): regulator
  contributions α_ji·A_i(t), dominance per window, regulatory load, TF removal effects, the TF → target network, and
  identifiability across starts, including β splits set by the β regulariser rather than the data (`ms-beta-split`)
  and all four KKT conditions per start.
- TikZ export of every panel compiled with pdflatex and lualatex in CI.
- Compare (two runs, with further open runs overlaid) and What-if (α/β edits, TF knockouts from one target or all,
  inhibition, other starts, transforms; the run's objective with its regulariser; scenario in the URL).
- Docs: README, user guide (`docs/user-guide.md`), TFOpt run-bundle reference (`docs/bundle.md`), TikZ export with
  an example per target; the Pages demo with TFOpt's synthetic example.
- Design: plotting audit of TFOpt 0.2.0 (`docs/design/PLOT_AUDIT.md`) and the mapping memo (`docs/design/MAPPING.md`).

[Unreleased]: https://github.com/BioVisForge/tfopt-vis/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/BioVisForge/tfopt-vis/compare/v0.1.0...v0.3.0
[0.1.0]: https://github.com/BioVisForge/tfopt-vis/releases/tag/v0.1.0
