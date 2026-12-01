# Test fixtures

Every bundle here is written by **TFOpt** itself on its shipped **synthetic** example
(`tfopt.examples.write_example`: seeded random numbers, no real data), by `tests/fixtures/make_fixtures.py`:

| File | What |
|---|---|
| `synthetic.tfopt.zip` | the example as shipped: 4 starts, `prediction_transform = "clip"`, `loss_type = 0` |
| `synthetic-none.tfopt.zip` | the same inputs with `prediction_transform = "none"` (run comparison) |
| `synthetic-softplus.tfopt.zip` | the same inputs with `prediction_transform = "softplus"` (a third run for overlays; residuals are not zero) |
| `synthetic-l2.tfopt.zip` | the same inputs with `loss_type = 5` (squared error + λ1·Σ\|β\| + λ2·Σβ², the reference run's objective) |
| `variants/*.tfopt.zip` | loader-test variants derived from `synthetic` with pyarrow (see `VARIANTS` in the script) |

The example covers every case of TFOpt's model: TFA has a protein row and two sites, TFB a protein row only, TFC two
sites and no protein row (its input3 mRNA is the TF-level series), TFD no series (excluded with its edge G4 ← TFD).

Producer: TFOpt 0.2.0 (`tfopt==0.2.0` from PyPI, tag `v0.2.0` = `c24d5cb`), pinned in
`tests/requirements-fixtures.txt`. The runs use paths relative to a fresh temporary folder, so no user or machine path
enters a bundle.

Regenerate: `pip install -r tests/requirements-fixtures.txt && python tests/fixtures/make_fixtures.py`.
The CI job "Fixtures match pinned TFOpt" regenerates them and runs `compare_fixtures.py`, which fails on any
difference in content: discrete values exactly, floats to 1e-6 relative plus an absolute 1e-8 × the table's largest
value, residual-type columns to 1e-8 absolute, with the fields that record when and where a bundle was written
excluded; the script prints the list.
