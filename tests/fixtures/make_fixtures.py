#!/usr/bin/env python3
"""Write the bundle schema 1.1 fixtures of tfopt-vis (``tests/fixtures/v1.1``) with TFOpt itself.

Every bundle is written by TFOpt (`tfopt.api.run`) on TFOpt's shipped *synthetic* example (invented accessions, seeded
random numbers, no real data):

- ``synthetic``            the example as shipped (4 starts, ``prediction_transform = "clip"``, ``loss_type = 0``);
- ``synthetic-l5``         ``loss_type = 5``: the penalty scaled by the variance of the observed series (loss_version 2);
- ``synthetic-l6``         ``loss_type = 6``, with awkward ids and signed network edges (see ``awkward_cases``);
- ``synthetic-reference``  ``loss_type = 5`` and a network of unknown terms: stored by reference, no input4;
- ``synthetic-study``      the example as a study folder;
- ``newer-minor``          ``synthetic`` relabelled 1.2 with an unknown table and column.

The other fixtures are frozen: TFOpt 0.2.0 wrote them (bundle schema 1.0), as tests/fixtures/SOURCE.md records.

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
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

RUNS = {"synthetic": {}, "synthetic-l5": {"loss_type": 5}, "synthetic-l6": {"loss_type": 6},
        "synthetic-reference": {"loss_type": 5}, "synthetic-study": {}}
RELATIVE = {"input1": "data/input1.csv", "input3": "data/input3.csv", "network": "data/network", "results_dir": "results"}
#: Directory of the bundles this script writes (bundle schema 1.1). Everything else is frozen (see SOURCE.md).
NEW = "v1.1"


def awkward_cases(folder: Path) -> None:
    """Ids that a viewer can get wrong: G3 and G4 share a symbol, G2 has none, one mRNA row cannot be mapped, and the
    network records signs. The series and the edges are unchanged."""
    import pandas as pd
    from tfopt.examples import ACCESSIONS as ACC

    path = folder / "data/input3.csv"
    t = pd.read_csv(path)
    t.loc[t["GeneID"] == ACC["G4"], "gene"] = "G3"
    t.loc[t["GeneID"] == ACC["G2"], "gene"] = None
    extra = t[t["GeneID"] == ACC["G1"]].assign(GeneID="NOT_MAPPED", gene=None)
    pd.concat([t, extra]).to_csv(path, index=False)
    path = folder / "data/network/edges.parquet"
    t = pq.read_table(path)
    names = {v: k for k, v in ACC.items()}
    ends = [c for c in t.column_names if c in ("source", "target", "source_id", "target_id")]
    sign = {("TFA", "G1"): 1, ("TFA", "G2"): -1, ("TFB", "G2"): 1}
    new = [sign.get(tuple(names[r[c]] for c in ends), 0) for r in t.to_pylist()]
    i = t.schema.get_field_index("sign")
    pq.write_table(t.set_column(i, t.schema.field(i), pa.array(new, t.schema.field(i).type)), path)


def by_reference(folder: Path) -> None:
    """The same network with unknown terms: TFOpt then names it by sha256 only and does not copy it."""
    from tfopt.examples import example_tables
    from tfopt.processing.ptmweave_net import convert_input4

    shutil.rmtree(folder / "data/network")
    example_tables()[2].to_csv(folder / "input4.csv", index=False)
    convert_input4(folder / "input4.csv", folder / "data/network")


def relative_paths(files: dict[str, bytes], work: Path) -> None:
    """TFOpt records a study folder by its absolute path: name it relative to the temporary folder instead."""
    m = manifest(files)
    for name in [n for n in files if n.endswith(".json") and n != "manifest.json"]:
        files[name] = files[name].replace(f"{work}/".encode(), b"")
        relist(files, m, name)
    m["config"] = json.loads(json.dumps(m["config"]).replace(f"{work}/", ""))
    m["config_sha256"] = hashlib.sha256(json.dumps(m["config"], sort_keys=True).encode()).hexdigest()  # as bundle/build.py
    set_manifest(files, m)


def run_example(work: Path, name: str, overrides: dict) -> Path:
    from tfopt import api
    from tfopt.examples import write_example, write_example_study

    folder = work / name
    options = dict(plots=False, fit_analysis=True, report=False, n_jobs=1, **overrides)
    here = os.getcwd()
    if name == "synthetic-study":
        write_example_study(folder, n_starts=4)
        os.chdir(work)
        try:
            return (work / api.run(api.load_study(Path(name), **options), quiet=True).bundle).resolve()
        finally:
            os.chdir(here)
    config_file = write_example(folder, n_starts=4)
    if name == "synthetic-l6":
        awkward_cases(folder)
    if name == "synthetic-reference":
        by_reference(folder)
    os.chdir(folder)
    try:
        paths = {k: Path(v) for k, v in RELATIVE.items()}
        result = api.run(api.load_config(config_file.name, **options, **paths), quiet=True)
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

def v_newer_minor(files, m):
    """bundle_schema 1.2 with an extra table and an extra column: readable, unknown parts ignored."""
    m["bundle_schema"] = "1.2"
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


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="tests/fixtures")
    ap.add_argument("--only", nargs="*", help="regenerate only these runs (no variants unless 'synthetic' is among them)")
    args = ap.parse_args()
    out = Path(args.out) / NEW
    runs = {k: v for k, v in RUNS.items() if not args.only or k in args.only}
    out.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="tfopt-example-"))
    try:
        # one process per run: each changes its working folder, and they do not depend on each other
        with ProcessPoolExecutor(min(len(runs), os.cpu_count() or 1), mp_context=get_context("spawn")) as pool:
            jobs = {name: pool.submit(run_example, work, name, overrides) for name, overrides in runs.items()}
            for name, job in jobs.items():
                root, files = read_zip(job.result())
                if name == "synthetic-study":
                    relative_paths(files, work.resolve())
                # rewrite with fixed entry dates so the committed zip changes only when its content does
                write_zip(out / f"{name}.tfopt.zip", root, files)
                print("wrote", out / f"{name}.tfopt.zip")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    if "synthetic" in runs:
        root, files = read_zip(out / "synthetic.tfopt.zip")
        v_newer_minor(files, manifest(files))
        write_zip(out / "newer-minor.tfopt.zip", root, files)


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)  # pyarrow's thread pool can hang the interpreter's shutdown
