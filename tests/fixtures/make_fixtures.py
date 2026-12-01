#!/usr/bin/env python3
"""Write the test fixtures of tfopt-vis with TFOpt itself.

Every bundle here is written by TFOpt (`tfopt.api.run`) on TFOpt's shipped *synthetic* example
(`tfopt.examples.write_example`: seeded random numbers, no real data). Four runs of the same inputs:

- ``synthetic``          the example as shipped (4 starts, ``prediction_transform = "clip"``, ``loss_type = 0``);
- ``synthetic-none``     ``prediction_transform = "none"`` (run comparison);
- ``synthetic-softplus`` ``prediction_transform = "softplus"`` (a third run for overlays; the model cannot reproduce
  the clipped targets exactly, so its residuals are not zero);
- ``synthetic-l2``       ``loss_type = 5`` (squared error + λ1·Σ|β| + λ2·Σβ², the objective of the reference run): the
  β-split analysis (identifiability) and the objective decomposition are tested on it.

Then the loader-test variants are derived from ``synthetic`` (see VARIANTS below) with pyarrow.

The runs happen in a fresh temporary folder (``tempfile``, which follows TMPDIR) with the run's paths given relative
to it, so no user or machine path enters the bundle (``config``, ``run_config.json``, the log); the folder is deleted
when the script ends.

Usage:  python tests/fixtures/make_fixtures.py [--out tests/fixtures]
Needs:  TFOpt (pinned in tests/requirements-fixtures.txt) and pyarrow, e.g. `pip install -r tests/requirements-fixtures.txt`.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

RUNS = {"synthetic": {}, "synthetic-none": {"prediction_transform": "none"},
        "synthetic-softplus": {"prediction_transform": "softplus"}, "synthetic-l2": {"loss_type": 5}}
RELATIVE = {"input1": "data/input1.csv", "input3": "data/input3.csv", "input4": "data/input4.csv", "results_dir": "results"}


def run_example(work: Path, name: str, overrides: dict) -> Path:
    from tfopt import api
    from tfopt.examples import write_example

    folder = work / name
    config_file = write_example(folder, n_starts=4)
    here = os.getcwd()
    os.chdir(folder)
    try:
        paths = {k: Path(v) for k, v in RELATIVE.items()}
        config = api.load_config(config_file.name, plots=False, fit_analysis=True, report=False, n_jobs=1, **paths, **overrides)
        result = api.run(config, quiet=True)
        return (folder / result.bundle).resolve()
    finally:
        os.chdir(here)


# ------------------------------------------------------------------------------------------ zip helpers

def read_zip(path: Path) -> tuple[str, dict[str, bytes]]:
    with zipfile.ZipFile(path) as zf:
        names = [n for n in zf.namelist() if not n.endswith("/")]
        root = min((n for n in names if n.endswith("manifest.json")), key=len)[: -len("manifest.json")]
        return root, {n[len(root):]: zf.read(n) for n in names}


def write_zip(path: Path, root: str, files: dict[str, bytes]) -> None:
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name in sorted(files):
            info = zipfile.ZipInfo(root + name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(info, files[name])


def manifest(files: dict[str, bytes]) -> dict:
    return json.loads(files["manifest.json"])


def set_manifest(files: dict[str, bytes], m: dict) -> None:
    files["manifest.json"] = json.dumps(m, indent=2).encode()


def relist(files: dict[str, bytes], m: dict, path: str) -> None:
    """Update a file's sha256 and size in the manifest after changing it."""
    for f in m["files"]:
        if f["path"] == path:
            f["sha256"] = hashlib.sha256(files[path]).hexdigest()
            f["bytes"] = len(files[path])


def parquet_bytes(table: pa.Table) -> bytes:
    buf = io.BytesIO()
    pq.write_table(table, buf)
    return buf.getvalue()


def read_table(files: dict[str, bytes], path: str) -> pa.Table:
    return pq.read_table(io.BytesIO(files[path]))


# ------------------------------------------------------------------------------------------ variants

def v_tampered(files, m):
    """One byte of a table changed, manifest unchanged: sha256 mismatch."""
    p = "tables/knockout_effects.parquet"
    b = bytearray(files[p])
    b[len(b) // 2] ^= 0xFF
    files[p] = bytes(b)


def v_missing_listed_file(files, m):
    """A file listed in the manifest is absent."""
    del files["tables/curve_similarity.parquet"]


def v_unlisted_file(files, m):
    """An extra file that the manifest does not list: a warning only."""
    files["notes/extra.txt"] = b"not listed in the manifest\n"


def v_schema_2(files, m):
    m["bundle_schema"] = "2.0"
    set_manifest(files, m)


def v_schema_number(files, m):
    m["bundle_schema"] = 1.0
    set_manifest(files, m)


def v_core_missing(files, m):
    """A core table removed from the files and the manifest."""
    del files["tables/edge_weights.parquet"]
    m["files"] = [f for f in m["files"] if f["path"] != "tables/edge_weights.parquet"]
    set_manifest(files, m)


def v_noncore_missing_listed(files, m):
    del files["tables/regulatory_load.parquet"]
    m["files"] = [f for f in m["files"] if f["path"] != "tables/regulatory_load.parquet"]
    # TFOpt names a missing table "table <name>" (bundle/build.py)
    m["missing"].append({"item": "table regulatory_load", "reason": "removed for a tfopt-vis test"})
    set_manifest(files, m)


def v_noncore_missing_unlisted(files, m):
    del files["tables/regulatory_load.parquet"]
    m["files"] = [f for f in m["files"] if f["path"] != "tables/regulatory_load.parquet"]
    set_manifest(files, m)


def v_newer_minor(files, m):
    """bundle_schema 1.1 with an extra table and an extra column: readable, unknown parts ignored."""
    m["bundle_schema"] = "1.1"
    t = pa.table({"mrna": pa.array(["a", "b"]), "score": pa.array([1.0, None])})
    files["tables/future_table.parquet"] = parquet_bytes(t)
    m["files"].append({"path": "tables/future_table.parquet", "sha256": "", "bytes": 0, "kind": "table",
                       "table": "future_table", "rows": 2,
                       "columns": [{"name": "mrna", "dtype": "string", "nullable": False},
                                   {"name": "score", "dtype": "float64", "nullable": True}]})
    relist(files, m, "tables/future_table.parquet")
    p = "tables/metrics.parquet"
    t = read_table(files, p)
    files[p] = parquet_bytes(t.append_column("future_column", pa.array(["x"] * t.num_rows)))
    entry = next(f for f in m["files"] if f["path"] == p)
    entry["columns"].append({"name": "future_column", "dtype": "string", "nullable": False})
    relist(files, m, p)
    set_manifest(files, m)


def v_wrong_dtype(files, m):
    """edge_weights.alpha written as string although the contract says float64 (manifest says float64)."""
    p = "tables/edge_weights.parquet"
    t = read_table(files, p)
    i = t.schema.get_field_index("alpha")
    files[p] = parquet_bytes(t.set_column(i, "alpha", pa.array([f"{v:.6g}" for v in t["alpha"].to_pylist()])))
    relist(files, m, p)
    set_manifest(files, m)


def v_null_in_nonnullable(files, m):
    """A null in edge_weights.tf, which the contract declares non-nullable."""
    p = "tables/edge_weights.parquet"
    t = read_table(files, p)
    i = t.schema.get_field_index("tf")
    vals = t["tf"].to_pylist()
    vals[0] = None
    files[p] = parquet_bytes(t.set_column(i, "tf", pa.array(vals, pa.string())))
    relist(files, m, p)
    set_manifest(files, m)


def v_nulls(files, m):
    """Valid bundle with nulls in nullable columns: they must stay null (never 0, "" or false)."""
    p = "tables/observed.parquet"
    t = read_table(files, p)
    vals = t["value"].to_pylist()
    vals[1] = None
    files[p] = parquet_bytes(t.set_column(t.schema.get_field_index("value"), "value", pa.array(vals, pa.float64())))
    relist(files, m, p)
    p = "tables/knockout_effects.parquet"
    t = read_table(files, p)
    vals = t["delta_auc"].to_pylist()
    vals[0] = None
    files[p] = parquet_bytes(t.set_column(t.schema.get_field_index("delta_auc"), "delta_auc",
                                          pa.array(vals, pa.float64())))
    relist(files, m, p)
    p = "tables/convergence.parquet"
    t = read_table(files, p)
    vals = t["kkt_passed"].to_pylist()
    vals[0] = None
    files[p] = parquet_bytes(t.set_column(t.schema.get_field_index("kkt_passed"), "kkt_passed", pa.array(vals, pa.bool_())))
    relist(files, m, p)
    set_manifest(files, m)


def v_params_mismatch(files, m):
    """arrays/multistart_params.npy no longer equals multistart_parameters (sha256 relisted): a bundle warning."""
    p = "arrays/multistart_params.npy"
    x = np.load(io.BytesIO(files[p]))
    x[0, 0] += 0.25
    buf = io.BytesIO()
    np.save(buf, x)
    files[p] = buf.getvalue()
    relist(files, m, p)
    set_manifest(files, m)


VARIANTS = {
    "tampered": v_tampered,
    "missing-listed-file": v_missing_listed_file,
    "unlisted-file": v_unlisted_file,
    "schema-2": v_schema_2,
    "schema-number": v_schema_number,
    "core-missing": v_core_missing,
    "noncore-missing-listed": v_noncore_missing_listed,
    "noncore-missing-unlisted": v_noncore_missing_unlisted,
    "newer-minor": v_newer_minor,
    "wrong-dtype": v_wrong_dtype,
    "null-in-nonnullable": v_null_in_nonnullable,
    "nulls": v_nulls,
    "params-mismatch": v_params_mismatch,
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="tests/fixtures")
    ap.add_argument("--only", nargs="*", help="regenerate only these runs (no variants unless 'synthetic' is among them)")
    args = ap.parse_args()
    out = Path(args.out)
    runs = {k: v for k, v in RUNS.items() if not args.only or k in args.only}
    (out / "variants").mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="tfopt-example-"))
    try:
        for name, overrides in runs.items():
            bundle = run_example(work, name, overrides)
            root, files = read_zip(bundle)
            # rewrite with fixed entry dates so the committed zip changes only when its content does
            write_zip(out / f"{name}.tfopt.zip", root, files)
            print("wrote", out / f"{name}.tfopt.zip")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    if "synthetic" not in runs:
        return
    root, base = read_zip(out / "synthetic.tfopt.zip")
    for vname, fn in VARIANTS.items():
        files = dict(base)
        fn(files, manifest(files))
        write_zip(out / "variants" / f"{vname}.tfopt.zip", root, files)
    print("wrote", len(VARIANTS), "variants")


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)  # pyarrow's thread pool can hang the interpreter's shutdown
