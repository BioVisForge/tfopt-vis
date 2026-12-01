# tfopt-vis

> [!IMPORTANT]
> **Pre-alpha: under active development.** Nothing is released yet; the bundle contract may still change.

**tfopt-vis** is an offline, single-file viewer for **TFOpt** run bundles: transcription-factor–mRNA regulation optimisation (TF activities, α/β weights, regulator contributions).
It is the architectural twin of [kinopt-vis](https://github.com/BioVisForge/kinopt-vis) (itself built from
[phoskintime-vis](https://github.com/BioVisForge/phoskintime-vis)): same framework, structure, UI and layout, so the
viewers feel like one family. Only the data logic and the plots are TFOpt's.

## How it fits together

```
TFOpt run  ──▶  run bundle (<run>.tfopt/ or <run>.tfopt.zip)  ──▶  tfopt-vis (in the browser, offline)
                       manifest.json + tables/*.parquet + arrays/*.npy + provenance/ + resim/
```

- **Producer:** [TFOpt](https://github.com/bibymaths/TFOpt) writes the run bundle.
- **Contract:** the bundle is validated against `contracts/tfopt/<version>/`
  (`manifest.schema.json`, `tables.json`), published by TFOpt. Null means missing, never 0.
- **Stack** (as kinopt-vis): Svelte 5, SveltePlot, Vite; built into one offline HTML file;
  ajv (schema validation), fflate (zip), hyparquet (Parquet), jsPDF + svg2pdf.js (PDF export).

## Status

The app shell, loader and exports are in place; the TFOpt views are being added section by section
(see [docs/ROADMAP.md](docs/ROADMAP.md)).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
Questions: [SUPPORT.md](SUPPORT.md).

## Citation

See [CITATION.cff](CITATION.cff).

## License

BSD-3-Clause, see [LICENSE](LICENSE).
