# tfopt-vis user guide

tfopt-vis shows a TFOpt run: how well each target mRNA is fitted, what each transcription factor's activity looks like
and which series it is built from, how the α / β weights split, what each TF contributes to each target, how well the
weights are determined across starts, and whether the solution satisfies its constraints and optimality conditions.
It works in the browser tab, offline; nothing is uploaded.

## Open a bundle

- **Single file:** download `tfopt-vis-<version>.html` from the
  [latest release](https://github.com/BioVisForge/tfopt-vis/releases/latest), check it against `SHA256SUMS`, and open it
  from disk. No server and no network are needed.
- **Demo:** https://biovisforge.github.io/tfopt-vis/ offers TFOpt's synthetic example (three runs of the same inputs
  with the transforms clip, none and softplus, and one of TFOpt 0.3.0 with loss 5).
- **Open zip…** for `<run>.tfopt.zip`, **Open folder…** for `<run>.tfopt/`, or drop either on the page. Several bundles
  can be open at once (top bar chips); the active one drives every section.

Every file is verified before the bundle opens ([what is checked](bundle.md#checks-when-a-bundle-opens)). A bundle
that fails is refused with the reasons listed; **Open unverified** opens it anyway, with a red banner and every
export marked UNVERIFIED.

## Navigate

| Section | Questions |
|---|---|
| Overview | Which run is this (TFOpt version, settings, seeds, selected start)? Is it verified? Objective, SSE, R², starts accepted, constraint / KKT / reconstruction checks, negative predictions, TF-level series per source, model equation, provenance and log. |
| Inputs & coverage | How many TFs per target and targets per TF; which input4 edges were excluded; which data (protein row, sites, mRNA) each TF has and which the model used; missing observations. |
| Fit quality | Observed vs estimated per target with residuals; goodness of fit with TFOpt's bands; residual diagnostics; R² and RMSE per target; AUC and Fréchet similarity. |
| TF activities | A_i(t) of every TF; its components (β·X, β·S) and source; how input1 was taken at the RNA times; protein vs site parts. |
| α / β weights | α per target and the α = 0 pattern; signed β per TF (TF-level vs sites); distributions; β at bounds. |
| Contributions & knockouts | α_ji·A_i(t) per target; dominance per time window; regulatory load; TF removal effects (ΔAUC = baseline − knockout). |
| Network | The TF → target graph by contribution, knockout effect or α; node degrees. |
| Starts & identifiability | Objective by start; spread of α / β over near-best starts; β splits set by the regulariser rather than the data; agreement on the dominant TF; KKT per start. |
| Diagnostics | Objective split into data and regulariser (recomputed and checked); constraints; KKT conditions and multipliers; reconstruction; negative predictions; tables of a newer schema. |
| Compare | Two open runs side by side. |
| What-if | The model recomputed with edits. |

The **context bar** (target mRNA and TF) drives every dependent panel and the URL, so a link reproduces the view;
clicking a bar, cell or node sets it. **Ctrl/⌘ + K** opens the command palette (sections, panels, targets, TFs,
actions); **?** lists the shortcuts. The inspector (ⓘ) shows the bundle's identity, the file checks and, for the
focused panel, its data source, the TFOpt function behind it and its plotting-audit ids.

Bundles of TFOpt 0.3.0 identify proteins by UniProt accession. The viewer shows gene symbols; an id appears when there is no
symbol, or beside a symbol that several ids share. Search finds either, links hold the id, and CSV files have both.

## Panels

Each panel has a ⋯ menu: **View data** (the plotted rows), CSV, PNG (600 dpi), SVG, vector PDF and TikZ/PGFPlots
([TikZ export](tikz-export.md)), and a deep link. "Export all panels…" in the palette writes a zip. Exports carry the
bundle id, the TFOpt version and the panel id. A panel that cannot be drawn says why (the table is absent, with the
manifest's reason if it gives one).

## Compare runs

Open two or more bundles and choose **Compare**: provenance and configuration differences, metrics and checks,
objective by start, α / β of A against B (paired by position when both bundles have the same parameter order, else
by name; parameters present in one run only are listed), the fit of the selected target (further open bundles
overlaid) and the knockout effects of every edge. Warnings at the top name differences that mislead: loss versions
(objectives of losses 5 and 6 differ between TFOpt 0.2.0 and 0.3.0), input files, networks, and kinds of protein names. **Deltas (CSV)** and **Report (HTML)** download the comparison.

## What-if

The TFOpt model is recomputed in the tab from the bundle's `resim/` files: with unchanged weights it reproduces
Estimated (the baseline check at the top). Add edits:

- set α of an edge or β of a component (optionally renormalising the others to Σ = 1);
- knock a TF out of the selected target or of every target (TFOpt's fixed-parameter removal; optionally
  renormalising the remaining α);
- inhibit a TF's activity by a factor;
- use another start's weights;
- change the prediction transform.

The result shows the baseline and scenario prediction of the selected target (difference shaded), ΔAUC and Δpeak of
every target with TFOpt's sign, the dominant TF before and after, the fit (SSE, RMSE, pooled R²) and the run's
objective with its β regulariser, and every weight that leaves TFOpt's constraints. The scenario is kept in the URL.
There is no refitting.

## Keyboard and accessibility

Every control is reachable by keyboard; dialogs are native; colours follow Okabe–Ito (categories), viridis
(sequential) and RdBu (diverging); light and dark themes and two densities are in the top bar. The app is checked with
axe (WCAG 2 A/AA) on every section in both themes.
