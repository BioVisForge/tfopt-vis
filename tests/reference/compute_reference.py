#!/usr/bin/env python3
"""Write tests/reference/scenarios.json: what-if scenarios computed by TFOpt's own analysis functions.

For each scenario the α / β of a fixture bundle's workbook are edited (as tfopt-vis's `applyEdits` does, with the same
floating-point operations), and TFOpt computes the result with its own code:
`tfopt.fitanalysis.regulatory.analyze` (TF activities, predictions, contributions, knockouts, dominance, loads) on the
fixture's own inputs (provenance/inputs), and `tfopt.fitanalysis.metrics.fit_metrics` (fit of the prediction).
tests/parity/whatif.test.ts compares tfopt-vis's engine with it (docs/design/MAPPING.md §4.3).

Usage:  python tests/reference/compute_reference.py [--out tests/reference/scenarios.json]
Needs:  TFOpt (tests/requirements-fixtures.txt).
"""
from __future__ import annotations

import argparse
import dataclasses
import io
import json
import math
import os
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

FIX = Path(__file__).resolve().parent.parent / "fixtures"
# Schema 1.0 bundles (TFOpt 0.2.0) and 1.1 bundles (0.3.0): the same functions of the installed TFOpt for both
FIXTURES = ("synthetic", "synthetic-softplus", "synthetic-l2", "v1.1/synthetic", "v1.1/synthetic-l5")


def read_bundle(path: Path, work: Path):
    with zipfile.ZipFile(path) as zf:
        names = [n for n in zf.namelist() if not n.endswith("/")]
        root = min((n for n in names if n.endswith("manifest.json")), key=len)[: -len("manifest.json")]
        files = {n[len(root):]: zf.read(n) for n in names}
    for name in ("input1.csv", "input3.csv"):
        (work / name).write_bytes(files[f"provenance/inputs/{name}"])
    manifest = json.loads(files["manifest.json"])
    params = pq.read_table(io.BytesIO(files["tables/multistart_parameters.parquet"])).to_pandas()
    # schema 1.1: gene symbol -> id, so that the scenarios below can name genes
    edges = pq.read_table(io.BytesIO(files["tables/edge_weights.parquet"])).to_pandas()
    ids = {}
    if "target_gene" in edges:
        ids = {**dict(zip(edges["target_gene"], edges["mrna"])), **dict(zip(edges["tf_gene"], edges["tf"]))}
    return manifest, files["provenance/tfopt_results.xlsx"], params, ids


def renorm(values: list[float], k: int) -> list[float]:
    """The others scaled so that the whole sums to 1 (tfopt-vis scenario.ts `renorm`, same operations)."""
    rest = 0.0
    for j, v in enumerate(values):
        if j != k:
            rest = rest + v
    want = 1 - values[k]
    if rest == 0:
        return values
    return [v if j == k else v * want / rest for j, v in enumerate(values)]


def apply_edits(alpha: pd.DataFrame, beta: pd.DataFrame, edits: list[dict], params: pd.DataFrame):
    alpha, beta = alpha.copy(), beta.copy()
    transform = None
    for e in edits:
        kind = e["kind"]
        if kind == "start":
            p = params[params["start"] == e["start"]]
            a = {(r.mrna, r.tf): r.value for r in p[p["parameter"] == "alpha"].itertuples()}
            b = {(r.tf, r.component if isinstance(r.component, str) else ""): r.value
                 for r in p[p["parameter"] == "beta"].itertuples()}
            alpha["Value"] = [a[(m, t)] for m, t in zip(alpha["mRNA"], alpha["TF"])]
            beta["Value"] = [b[(t, s)] for t, s in zip(beta["TF"], beta["PSite"])]
        elif kind == "transform":
            transform = e["transform"]
        elif kind in ("alpha", "knockout"):
            if kind == "alpha":
                targets = [e["mrna"]]
            else:
                targets = [e["mrna"]] if e["mrna"] else list(dict.fromkeys(alpha.loc[alpha["TF"] == e["tf"], "mRNA"]))
            for m in targets:
                idx = list(alpha.index[alpha["mRNA"] == m])
                ks = [j for j, i in enumerate(idx) if alpha.at[i, "TF"] == e["tf"]]
                if not ks:
                    continue
                k = ks[0]
                vals = [float(alpha.at[i, "Value"]) for i in idx]
                vals[k] = float(e["value"]) if kind == "alpha" else 0.0
                if e["renormalize"]:
                    vals = renorm(vals, k)
                for i, v in zip(idx, vals):
                    alpha.at[i, "Value"] = v
        elif kind == "beta":
            idx = list(beta.index[beta["TF"] == e["tf"]])
            comp = e["component"] or ""
            k = [j for j, i in enumerate(idx) if beta.at[i, "PSite"] == comp][0]
            vals = [float(beta.at[i, "Value"]) for i in idx]
            vals[k] = float(e["value"])
            if e["renormalize"]:
                vals = renorm(vals, k)
            for i, v in zip(idx, vals):
                beta.at[i, "Value"] = v
        elif kind == "inhibit":
            mask = beta["TF"] == e["tf"]
            beta.loc[mask, "Value"] = beta.loc[mask, "Value"].astype(float) * float(e["factor"])
        else:
            raise ValueError(kind)
    return alpha, beta, transform


def scenarios_for(fixture: str, starts: list[int]) -> list[tuple[str, list[dict], bool]]:
    """(name, edits, renormalize knockouts) for a fixture."""
    out = [
        ("baseline-ko-renormalised", [], True),
        ("alpha G2 TFA 0.5 renormalised", [{"kind": "alpha", "mrna": "G2", "tf": "TFA", "value": 0.5, "renormalize": True}], False),
        ("alpha G3 TFC 0.9 raw", [{"kind": "alpha", "mrna": "G3", "tf": "TFC", "value": 0.9, "renormalize": False}], False),
        ("beta TFA S_10 0.2 renormalised", [{"kind": "beta", "tf": "TFA", "component": "S_10", "value": 0.2, "renormalize": True}], False),
        ("beta TFC TF-level 0.3 raw", [{"kind": "beta", "tf": "TFC", "component": None, "value": 0.3, "renormalize": False}], False),
        ("inhibit TFA x0.5", [{"kind": "inhibit", "tf": "TFA", "factor": 0.5}], False),
        ("knockout G2 TFB renormalised", [{"kind": "knockout", "tf": "TFB", "mrna": "G2", "renormalize": True}], False),
        ("knockout TFB everywhere renormalised", [{"kind": "knockout", "tf": "TFB", "mrna": None, "renormalize": True}], False),
    ]
    out += [(f"knockout {tf} everywhere", [{"kind": "knockout", "tf": tf, "mrna": None, "renormalize": False}], False)
            for tf in ("TFA", "TFB", "TFC")]
    out += [(f"start {s}", [{"kind": "start", "start": s}], False) for s in starts]
    out += [(f"transform {t}", [{"kind": "transform", "transform": t}], False) for t in ("clip", "none", "softplus")]
    out += [("start 0 + knockout TFA everywhere + transform none",
             [{"kind": "start", "start": starts[0]}, {"kind": "knockout", "tf": "TFA", "mrna": None, "renormalize": False},
              {"kind": "transform", "transform": "none"}], False)]
    return out


def clean(x):
    if isinstance(x, (float, np.floating)):
        return None if math.isnan(x) else float(x)
    if isinstance(x, (np.integer,)):
        return int(x)
    if isinstance(x, (np.bool_,)):
        return bool(x)
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [clean(v) for v in x]
    if x is pd.NA or x is None:
        return None
    return x


def records(df: pd.DataFrame) -> list[dict]:
    df = df.rename(columns={"mRNA": "mrna", "TF": "tf"})
    return [clean(r) for r in df.to_dict("records")]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent / "scenarios.json"))
    args = ap.parse_args()
    from tfopt.fitanalysis.metrics import fit_metrics
    from tfopt.fitanalysis.regulatory import analyze
    from tfopt.fitanalysis.workbook import load_workbook
    import tfopt

    result = {"producer": f"tfopt {tfopt.__version__}", "functions": [
        "tfopt.fitanalysis.regulatory.analyze", "tfopt.fitanalysis.metrics.fit_metrics"], "scenarios": []}
    for fixture in FIXTURES:
        with tempfile.TemporaryDirectory(prefix="tfopt-reference-") as tmp:
            work = Path(tmp)
            manifest, xlsx, params, ids = read_bundle(FIX / f"{fixture}.tfopt.zip", work)
            cfg = manifest["config"]
            base = load_workbook(io.BytesIO(xlsx).getvalue(), cfg["time_points"])
            starts = sorted(int(s) for s in params["start"].unique())
            for name, edits, renormalize in scenarios_for(fixture, starts):
                edits = [{k: ids.get(v, v) if k in ("mrna", "tf") else v for k, v in e.items()} for e in edits]
                alpha, beta, transform = apply_edits(base.alpha, base.beta, edits, params)
                wb = dataclasses.replace(base, alpha=alpha, beta=beta,
                                         prediction_transform=transform or base.prediction_transform)
                an = analyze(wb, str(work / "input1.csv"), str(work / "input3.csv"), lower_bound=cfg["lower_bound"],
                             upper_bound=cfg["upper_bound"], renormalize=renormalize,
                             ms_time_points=cfg["ms_time_points"], ms_alignment=cfg["ms_alignment"])
                genes = list(wb.observed.index)
                pred = np.vstack([an.targets[g]["prediction"] for g in genes])
                obs = wb.observed.loc[genes].to_numpy(dtype=float)
                metrics = fit_metrics(obs, pred) if np.isfinite(pred).all() else None
                result["scenarios"].append(clean({
                    "fixture": fixture, "name": name, "edits": edits, "renormalize_knockouts": renormalize,
                    "transform": wb.prediction_transform,
                    "prediction": {g: list(an.targets[g]["prediction"]) for g in genes},
                    "activity": {tf: list(v) for tf, v in an.effects.items()},
                    "edge_contributions": records(an.tables["edge_contributions"]),
                    "knockout_effects": records(an.tables["knockout_effects"].drop(columns=["analysis"])),
                    "target_dominant_regulators": records(an.tables["target_dominant_regulators"].drop(
                        columns=["reconstruction_max_error"])),
                    "regulatory_load": records(an.tables["regulatory_load"]),
                    "regulatory_effect_summary": records(an.tables["regulatory_effect_summary"]),
                    "metrics": metrics,
                }))
    Path(args.out).write_text(json.dumps(result, indent=1) + "\n")
    print(f"wrote {args.out}: {len(result['scenarios'])} scenarios")


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)
