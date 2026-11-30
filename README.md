# tfopt-vis

> [!IMPORTANT]
> **Pre-alpha: under active development.** Nothing is released yet; the bundle contract may still change.

**tfopt-vis** is an offline, single-file viewer for **TFOpt** run bundles: transcription-factor–mRNA regulation optimisation (TF activities, α/β weights, regulator contributions).
It is built the same way as [phoskintime-vis](https://github.com/BioVisForge/phoskintime-vis): same framework, structure,
UI and layout, so the three viewers feel like one family.

## How it fits together

```
TFOpt run  ──▶  run bundle (<run>.tfopt/ or <run>.tfopt.zip)  ──▶  tfopt-vis (in the browser, offline)
                       manifest.json + tables/*.parquet + arrays/*.npy + provenance/ + resim/
```

- **Producer:** [TFOpt](https://github.com/bibymaths/TFOpt) writes the run bundle.
- **Contract:** the bundle is validated against `contracts/tfopt/<version>/`
  (`manifest.schema.json`, `tables.json`), published by TFOpt. Null means missing, never 0.
- **Planned stack** (as phoskintime-vis): Svelte 5, SveltePlot, Vite; built into one offline HTML file;
  ajv (schema validation), fflate (zip), hyparquet (Parquet).

## Status

Repository scaffold only. See the issues and the roadmap for planned views.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
Questions: [SUPPORT.md](SUPPORT.md).

## Citation

See [CITATION.cff](CITATION.cff).

## License

BSD-3-Clause, see [LICENSE](LICENSE).
