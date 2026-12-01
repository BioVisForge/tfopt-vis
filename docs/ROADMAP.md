# Roadmap

tfopt-vis is built as the architectural twin of kinopt-vis 0.2.0, in pull requests of reasonable size:

1. Architecture: the kinopt-vis app (shell, loader, exports, tests, CI, release workflow), renamed for TFOpt.
2. Loader and contract: TFOpt's contract 1.0 (from TFOpt `v0.2.0`), fixtures written by TFOpt on its synthetic
   example, broken variants, the fixtures CI job; plotting audit and mapping (`docs/design/`).
3. In-browser TFOpt model and parity tests against TFOpt's own tables and analysis functions.
4. Sections: inputs, fit, TF activities, α/β weights, contributions and knockouts, network, starts and
   identifiability, diagnostics.
5. Compare and what-if.
6. Docs, Pages demo, release v0.1.0.
