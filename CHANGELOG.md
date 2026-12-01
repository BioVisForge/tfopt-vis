# Changelog

All notable changes to tfopt-vis are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
- Design: plotting audit of TFOpt 0.2.0 (`docs/design/PLOT_AUDIT.md`) and the mapping memo (`docs/design/MAPPING.md`).
