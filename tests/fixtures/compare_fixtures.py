#!/usr/bin/env python3
"""Compare regenerated fixtures with the committed ones; exit 1 on any difference.

Two TFOpt runs cannot produce byte-identical bundles (timestamps, bundle id, run times, workbook metadata), so the
comparison is on content (docs/design/MAPPING.md §5.1):

- the same zips, and in each the same file list;
- every table (tables/, resim/) and array decoded and compared cell by cell: strings, booleans, integers and nulls
  exactly; floats to RTOL relative + ATOL absolute. Two runs of TFOpt's optimiser on different CPUs reach the same
  optimum but differ at about 3e-9 relative (parameters) and 1e-11 absolute (near-zero KKT residuals), seen on GitHub's
  runners (kinopt-vis); every discrete result (selected start, accepted / passed flags, ranks, names, nulls) must still match;
- manifest.json without VOLATILE_MANIFEST fields (when and where a bundle was written; file hashes and sizes, which
  differ whenever the Parquet bytes do, while the decoded content is compared above);
- run_config.json and resim/model.json without timestamps; the workbook and the logs by name only.

Usage: python tests/fixtures/compare_fixtures.py <committed dir> <regenerated dir>
"""
from __future__ import annotations

import io
import json
import math
import os
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

RUN_DATE = re.compile(r"tfopt_\d{8}\.log")
RTOL, ATOL = 1e-6, 1e-10
# Derived columns that subtract near-equal numbers (ΔAUC of a weak edge, the distance of |AUC| to the diagonal) turn the
# optimiser's ~1e-9 differences into larger relative ones. A derived column inherits its error from the table's other
# columns, so every float cell also gets an absolute tolerance of COL_ATOL × the largest |value| in its table. Seen on
# GitHub's runners for the softplus run (ΔAUC 1.4e-9 apart on a scale of 1.2).
COL_ATOL = 1e-8
VOLATILE_MANIFEST = {"created_utc", "run_created_utc", "bundle_id"}
VOLATILE_PRODUCER = {"git_commit", "git_branch", "git_dirty"}
VOLATILE_FILE = {"sha256", "bytes"}
VOLATILE_COLUMNS = {("convergence", "runtime_s")}
# Residual-type columns measure the solver's precision (KKT stationarity ~1e-7 against a tolerance of 1e-5) and vary
# between runs well below their tolerances; they are compared to RESIDUAL_ATOL absolute, 1/1000 of TFOpt's 1e-5
# stationarity tolerance. Their pass/fail flags are compared exactly.
RESIDUAL_ATOL = 1e-8
RESIDUAL_COLUMNS = {("kkt_conditions", "residual"), ("multistart", "residual"), ("convergence", "kkt_stationarity"),
                    ("convergence", "kkt_primal_feasibility"), ("convergence", "kkt_dual_feasibility"),
                    ("convergence", "kkt_complementary_slackness"), ("convergence", "constr_violation"),
                    ("convergence", "final_error"), ("constraint_checks", "residual"), ("reconstruction", "max_abs_error"),
                    ("target_dominant_regulators", "reconstruction_max_error"), ("kkt_multipliers", "value")}
DATED_FILES = {"manifest.json", "data.xlsx"}
BY_NAME_ONLY = (".xlsx", ".log", ".csv")
# provenance/diagnostics.json's "nit" (iterations of the selected start) differed between two runs on the same machine
# (41 vs 1) while every start's nit in tables/convergence matched: TFOpt 0.2.0 does not write it reproducibly. The
# per-start iteration counts are compared in tables/convergence.
VOLATILE_DIAGNOSTICS = {"nit"}
VOLATILE_RUN_CONFIG = {"created_utc", "finished_utc", "started_utc", "runtime_s", "elapsed_s", "git", "tfopt_version_full", "host", "python"}


def read_zip(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as zf:
        names = [n for n in zf.namelist() if not n.endswith("/")]
        root = min((n for n in names if n.endswith("manifest.json")), key=len)[: -len("manifest.json")]
        return {n[len(root):]: zf.read(n) for n in names}


def close(a, b, atol: float = ATOL) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, float) or isinstance(b, float):
        if math.isnan(a) or math.isnan(b):
            return math.isnan(a) and math.isnan(b)
        return math.isclose(a, b, rel_tol=RTOL, abs_tol=atol)
    return a == b


def json_close(a, b) -> bool:
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(json_close(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(json_close(x, y) for x, y in zip(a, b))
    if isinstance(a, float) or isinstance(b, float):
        # JSON numbers: configuration (exact anyway) and run_config's KKT summary (residuals): RESIDUAL_ATOL
        return isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and close(float(a), float(b), RESIDUAL_ATOL)
    return a == b


def strip(d, volatile: set[str]):
    if isinstance(d, dict):
        return {k: strip(v, volatile) for k, v in d.items() if k not in volatile}
    if isinstance(d, list):
        return [strip(v, volatile) for v in d]
    return d


def without_dated_hashes(d):
    """Schema 1.1 names some files by sha256 that hold their time of writing: the network's manifest.json and a study's
    data.xlsx. Their hashes (and sizes) differ between runs; every other hash is compared."""
    if isinstance(d, list):
        return [without_dated_hashes(v) for v in d]
    if not isinstance(d, dict):
        return d
    dated = str(d.get("path") or "").endswith("data.xlsx")
    out = {k: without_dated_hashes(v) for k, v in d.items() if not (dated and k in VOLATILE_FILE)}
    if isinstance(out.get("files_sha256"), dict):
        out["files_sha256"] = {k: None if k in DATED_FILES else v for k, v in out["files_sha256"].items()}
    return out


def undated(files: dict[str, bytes]) -> dict[str, bytes]:
    """TFOpt names its log after the day of the run: compare it, and its manifest entry, without the date."""
    out = {RUN_DATE.sub("tfopt_DATE.log", n): v for n, v in files.items()}
    if "manifest.json" in out:
        out["manifest.json"] = RUN_DATE.sub("tfopt_DATE.log", out["manifest.json"].decode()).encode()
    return out


def compare_bundle(name: str, a: dict[str, bytes], b: dict[str, bytes]) -> list[str]:
    out: list[str] = []
    a, b = undated(a), undated(b)
    if set(a) != set(b):
        return [f"{name}: file lists differ: only committed {sorted(set(a) - set(b))}, only regenerated {sorted(set(b) - set(a))}"]
    for path in sorted(a):
        if path.endswith(".parquet"):
            ta, tb = pq.read_table(io.BytesIO(a[path])), pq.read_table(io.BytesIO(b[path]))
            if ta.schema != tb.schema:
                out.append(f"{name}/{path}: schema differs")
                continue
            if ta.num_rows != tb.num_rows:
                out.append(f"{name}/{path}: {ta.num_rows} vs {tb.num_rows} rows")
                continue
            table = Path(path).stem
            floats = [v for c in ta.column_names for v in ta[c].to_pylist() + tb[c].to_pylist() if isinstance(v, float) and not math.isnan(v)]
            scale = max((abs(v) for v in floats), default=0.0)
            for col in ta.column_names:
                if (table, col) in VOLATILE_COLUMNS:
                    continue
                xa, xb = ta[col].to_pylist(), tb[col].to_pylist()
                atol = RESIDUAL_ATOL if (table, col) in RESIDUAL_COLUMNS else max(ATOL, COL_ATOL * scale)
                for i, (x, y) in enumerate(zip(xa, xb)):
                    if not close(x, y, atol):
                        out.append(f"{name}/{path}: {col}[{i}] {x!r} vs {y!r}")
                        break
        elif path.endswith(".npy"):
            xa, xb = np.load(io.BytesIO(a[path])), np.load(io.BytesIO(b[path]))
            if xa.shape != xb.shape or not np.allclose(xa, xb, rtol=RTOL, atol=ATOL, equal_nan=True):
                out.append(f"{name}/{path}: array differs")
        elif path == "manifest.json":
            ma, mb = without_dated_hashes(json.loads(a[path])), without_dated_hashes(json.loads(b[path]))
            for m in (ma, mb):
                for k in VOLATILE_MANIFEST:
                    m.pop(k, None)
                for k in VOLATILE_PRODUCER:
                    m.get("producer", {}).pop(k, None)
                for f in m.get("files", []):
                    for k in VOLATILE_FILE:
                        f.pop(k, None)
            if not json_close(ma, mb):
                keys = [k for k in set(ma) | set(mb) if not json_close(ma.get(k), mb.get(k))]
                out.append(f"{name}/manifest.json differs in {sorted(keys)}")
        elif path.endswith(".json"):
            volatile = VOLATILE_RUN_CONFIG | (VOLATILE_DIAGNOSTICS if path == "provenance/diagnostics.json" else set())
            if path == "provenance/network/manifest.json":
                volatile = {"created"}
            ja, jb = strip(without_dated_hashes(json.loads(a[path])), volatile), strip(without_dated_hashes(json.loads(b[path])), volatile)
            if not json_close(ja, jb):
                keys = sorted(k for k in set(ja) | set(jb) if not json_close(ja.get(k), jb.get(k))) if isinstance(ja, dict) else []
                out.append(f"{name}/{path} differs in {keys}")
        elif path.endswith(BY_NAME_ONLY) or path.startswith("provenance/"):
            continue
        elif a[path] != b[path]:
            out.append(f"{name}/{path}: bytes differ")
    return out


def main() -> int:
    if sys.argv[1] == "--json":
        a, b = json.loads(Path(sys.argv[2]).read_text()), json.loads(Path(sys.argv[3]).read_text())
        ok = json_close(a, b)
        print(f"{sys.argv[2]} vs {sys.argv[3]}: {'no difference' if ok else 'DIFF'} (rtol {RTOL}, atol {RESIDUAL_ATOL})")
        return 0 if ok else 1
    committed, regenerated = Path(sys.argv[1]), Path(sys.argv[2])
    za = sorted(p.relative_to(committed) for p in committed.rglob("*.tfopt.zip"))
    zb = sorted(p.relative_to(regenerated) for p in regenerated.rglob("*.tfopt.zip"))
    print(f"excluded from the comparison: manifest {sorted(VOLATILE_MANIFEST)}, producer {sorted(VOLATILE_PRODUCER)}, "
          f"file {sorted(VOLATILE_FILE)}, columns {sorted(VOLATILE_COLUMNS)}, diagnostics.json {sorted(VOLATILE_DIAGNOSTICS)}, "
          f"files by name only {BY_NAME_ONLY}, hashes of files that hold a time {sorted(DATED_FILES)}; "
          f"floats rtol {RTOL} atol max({ATOL}, {COL_ATOL} × table max|x|); residual columns {sorted(RESIDUAL_COLUMNS)} atol {RESIDUAL_ATOL}")
    problems: list[str] = []
    if za != zb:
        problems.append(f"bundle sets differ: {sorted(set(map(str, za)) ^ set(map(str, zb)))}")
    for rel in za:
        if rel in zb:
            problems += compare_bundle(str(rel), read_zip(committed / rel), read_zip(regenerated / rel))
    for p in problems:
        print("DIFF", p)
    print(f"{len(za)} bundles compared, {len(problems)} difference(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    # os._exit: pyarrow's thread pool can hang the interpreter's shutdown after the work is done
    os._exit(code)
