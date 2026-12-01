# Changelog

All notable changes to tfopt-vis are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/BioVisForge/tfopt-vis/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/BioVisForge/tfopt-vis/releases/tag/v0.1.0
