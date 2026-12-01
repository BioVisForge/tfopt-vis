# TikZ export

Every plot panel exports PGFPlots code, made in the browser from the panel's plot specification and data. It works
offline. The design and its sources are in [design/TIKZ_EXPORT.md](design/TIKZ_EXPORT.md).

## Export

- **Panel menu (⋯) → Export TikZ / PGFPlots**: the panel's own defaults, journal single column.
- **Export options…**, then tick *TikZ / PGFPlots*: choose the target and override any default, with a preview.
  The preview draws the computed layout; LaTeX is not run in the browser.

The download is a zip:

| file | content |
|---|---|
| `<panel>-standalone.tex` | compiles on its own with `pdflatex` or `lualatex` |
| `<panel>.tex` | the `tikzpicture`, to `\input` in your paper |
| `<panel>-caption.tex` | caption text, with abbreviations spelled out and anything omitted stated |
| `data/` | the panel's rows as CSV; tables over 150 rows that the figure reads are `.dat` files |
| `model.json`, `layout.json` | the plotted data and the computed layout, label boxes included |
| `fonts/` | PKV Sans, used by the standalone file with LuaLaTeX |
| `README.txt`, `PROVENANCE.txt` | how to include the figure; bundle, producer and viewer version |

The panel *Other tables* has no plot and so no TikZ export; use its CSV.

## One example per target

The same panel (TF × time activity A_i(t), TFOpt's synthetic example), base size 8 pt.

| target | width × max height | example |
|---|---|---|
| Journal single column | 85 × 230 mm | ![single column](img/tikz/act-heatmap-single.png) |
| Journal double column | 178 × 230 mm | ![double column](img/tikz/act-heatmap-double.png) |
| A4 portrait (text area) | 160 × 247 mm | ![A4 portrait](img/tikz/act-heatmap-a4portrait.png) |
| A4 landscape (text area) | 247 × 160 mm | ![A4 landscape](img/tikz/act-heatmap-a4landscape.png) |
| Slide 16:9 | 160 × 90 mm | ![slide](img/tikz/act-heatmap-slide.png) |
| Custom | your width × height (here 120 × 90 mm) | ![custom](img/tikz/act-heatmap-custom.png) |

The height follows the content up to the maximum. If the content needs more, the file is still written and the
caption says so.

## Include a figure in a paper

Unzip into `figures/act-heatmap/`. In the preamble (the exact lines for your export are in its `README.txt`):

```latex
\usepackage{graphicx}
\usepackage{pgfplots}
\pgfplotsset{compat=1.18}
\usepgfplotslibrary{groupplots}
\usetikzlibrary{patterns}
% keep math sub- and superscripts at 6 pt or more (sizes as in README.txt)
\DeclareMathSizes{7}{7}{6}{6}
\DeclareMathSizes{8}{8}{6}{6}
\providecommand{\tovdatadir}{.}
```

In the text:

```latex
\begin{figure}
  \centering
  \renewcommand{\tovdatadir}{figures/act-heatmap}% needed when data/ holds .dat files
  \input{figures/act-heatmap/act-heatmap.tex}
  \caption{\input{figures/act-heatmap/act-heatmap-caption.tex}}
\end{figure}
```

Do not scale the figure with `\resizebox` or `\includegraphics[width=…]`: that would change the font sizes. Choose the
target that matches your column and export again.

## Override the defaults

| setting | default |
|---|---|
| Target, custom width and height | journal single column |
| Orientation | the figure's shape from the content: wide heat maps, many categories and long time axes → landscape, many rows → portrait. A4 targets keep their page unless you override it |
| Base size | 8 pt (8, 9, 10 or 11) |
| Title, axis, tick and legend size | base + 1, base, base − 1, base − 1; never below 6 pt, and title ≥ axis labels ≥ ticks and legend |
| Legend | inside if a corner is free, else above or below in columns, or right on wide figures |
| X ticks, Y ticks | as many as fit |
| X label angle | 0°, wrapped, 45° or 90°, then every k-th label (stated in the caption) |
| Colour map | viridis (sequential), blue–orange (diverging); also cividis, grey, RdBu |
| Colour bar | right on wide figures, else below |
| Cell labels | only when they fit |

Each panel has its own tuned preset in the panel registry (`src/lib/panels/registry.ts`, field `tikz`).

### Reproduce an export

Each `.tex` file records its settings:

```latex
% tfopt-vis-tikz-settings: {"target":"double","basePt":10, …}
```

Paste that line into *Reproduce an export* in the dialog and press *Apply*.

## What the layout changes, and says

- Long names are shortened in the middle; the caption lists `short = full`.
- When categories are too dense, every k-th is labelled; the data files keep all.
- Point labels that would overlap are left out and counted; network node names are never left out.
- Very large series are thinned for TeX (lines downsampled, overlapping points drawn once), and heat maps of more than
  3,000 cells are drawn as an image of the cells, built from the data, under vector axes and labels. The data files
  keep every value.
- Legend entries are told apart by dash pattern, mark shape or hatching as well as colour.

## Checks in CI

The job *TikZ export compiles* exports every panel of the three test bundles through the app and then:

1. checks at every target and base size that no label boxes overlap, no label leaves the figure or enters a plot
   area, and no text is below 6 pt (an estimate from font metrics);
2. compiles the files with `pdflatex` and `lualatex` (all targets for the first bundle, single column for the others);
   Synthetic data of real-run size (15,000 cells, 100,000 points) is compiled too;
3. reads each PDF: page size equals the computed size, smallest font ≥ 6 pt, and values read from the bundle appear at
   their coordinates.

Locally, with TeX Live installed: `npm run build:single && npx playwright test tests/e2e/tikz.spec.ts
--project=chromium && npm run test:tikz`.
