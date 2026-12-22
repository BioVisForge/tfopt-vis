# Test fixtures

Every bundle here is written by **TFOpt** itself on its shipped **synthetic** example
(`tfopt.examples.write_example`: seeded random numbers, no real data), by `tests/fixtures/make_fixtures.py`:

## Schema 1.0 (TFOpt 0.2.0), frozen

| File | What |
|---|---|
| `synthetic.tfopt.zip` | the example as shipped: 4 starts, `prediction_transform = "clip"`, `loss_type = 0` |
| `synthetic-none.tfopt.zip` | the same inputs with `prediction_transform = "none"` (run comparison) |
| `synthetic-softplus.tfopt.zip` | the same inputs with `prediction_transform = "softplus"` (a third run for overlays; residuals are not zero) |
| `synthetic-l2.tfopt.zip` | the same inputs with `loss_type = 5` (squared error + λ1·Σ\|β\| + λ2·Σβ², the reference run's objective) |
| `variants/*.tfopt.zip` | loader-test variants derived from `synthetic` with pyarrow  |

The example covers every case of TFOpt's model: TFA has a protein row and two sites, TFB a protein row only, TFC two
sites and no protein row (its input3 mRNA is the TF-level series), TFD no series (excluded with its edge G4 ← TFD).

Producer: TFOpt 0.2.0 (`tfopt==0.2.0` from PyPI, tag `v0.2.0` = `c24d5cb`), with the `make_fixtures.py` of tfopt-vis
v0.1.0. They are not regenerated: they are the regression test for bundles of TFOpt 0.2.0.

## Schema 1.1 (TFOpt 0.3.0), in `v1.1/`

| File | What |
|---|---|
| `synthetic.tfopt.zip` | the example as shipped (`loss_type = 0`) |
| `synthetic-l5.tfopt.zip` | `loss_type = 5`, loss version 2 with its `penalty_scale` |
| `synthetic-l6.tfopt.zip` | `loss_type = 6` and awkward cases: G3 and G4 share the symbol "G3", G2 has none, one input3 row is not mapped, three network edges have a sign |
| `synthetic-reference.tfopt.zip` | `loss_type = 5`, a network of unknown terms: stored by reference, no `input4.csv` |
| `synthetic-study.tfopt.zip` | the example as a study folder |
| `newer-minor.tfopt.zip` | `synthetic` relabelled 1.2 with an unknown table and column |

The accessions are invented: TFA–TFD = `Z9ZZT1`–`Z9ZZT4`, G1–G4 = `Z9ZZG1`–`Z9ZZG4`.

Producer: TFOpt 0.3.0 (`tfopt==0.3.0` from PyPI, tag `v0.3.0` = `f106e17`), pinned in `tests/requirements-fixtures.txt`.
The runs use paths relative to a fresh temporary folder. TFOpt 0.3.0 records a study folder by its absolute path; the script
makes it relative, so no user or machine path enters a bundle.

Regenerate: `pip install -r tests/requirements-fixtures.txt && python tests/fixtures/make_fixtures.py`.
The CI job "Fixtures match pinned TFOpt" regenerates them and runs `compare_fixtures.py`, which fails on any
difference in content: discrete values exactly, floats to 1e-6 relative plus an absolute 1e-8 × the table's largest
value, residual-type columns to 1e-8 absolute, with the fields that record when and where a bundle was written
excluded; the script prints the list.
