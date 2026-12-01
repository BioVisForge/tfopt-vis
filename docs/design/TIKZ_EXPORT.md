# TikZ / PGFPlots export: design note

Issue #17. Every plot panel exports PGFPlots code generated from the panel's plot specification and data
(never from the rendered SVG), in the browser, offline.

## Pipeline

1. **Model** (`src/lib/tikz/model.ts`): the captured plot specification (marks, data, channel accessors,
   scales) becomes plain data: axes, layers, legend entries, colour bar. Channel accessors are evaluated
   exactly as the screen marks evaluate them. Nothing is read from SVG geometry.
2. **Layout** (`src/lib/tikz/layout.ts`): a pure function of the model, the target and the panel preset.
   It decides figure size, orientation, font sizes, tick values, rotation, abbreviation, legend and colour-bar
   placement, whether cell labels fit, and the bounding box of every label.
3. **Emit** (`src/lib/tikz/emit.ts`): model + layout become a `groupplot`/`axis` picture. Axis boxes have
   explicit sizes (`scale only axis`), so the paper shows the layout that was computed.

The dialog preview draws the same layout in SVG. It is an approximation of the LaTeX result (TeX is not run
in the browser); CI compiles the real files with pdflatex and lualatex.

## Targets

| target | width × max height (mm) |
|---|---|
| journal single column | 85 × 230 |
| journal double column | 178 × 230 |
| A4 portrait (text area) | 160 × 247 |
| A4 landscape (text area) | 247 × 160 |
| slide 16:9 | 160 × 90 |
| custom | user's width × height |

Fonts: base 8–11 pt; title = base + 1, axis labels = base, ticks and legend = base − 1, never below 6 pt
(math sub/superscripts included).

## Colour

Sequential: viridis (default), cividis or grey: monotone lightness, so they survive greyscale and common
colour-vision deficiencies. Diverging: a blue–white–orange map whose two ends differ in lightness, so the
extremes stay distinguishable in greyscale; mid-range signs do not, which no diverging map can fully avoid.
Categorical series use Okabe–Ito colours **plus** distinct dash patterns and mark shapes.

## What is taken from each source

Licences as stated on 2026-11-30. **No code is copied from any of them**; only the ideas listed here.

| source | licence | taken |
|---|---|---|
| walmes/Tikz, leg.ufpr.br/~walmes/Tikz | none stated | nothing (statistics gallery; no reuse permitted without a licence) |
| MartinThoma/LaTeX-examples | MIT | idea: one standalone file per figure |
| PetarV-/TikZ | MIT | nothing relevant (conceptual diagrams) |
| alemelis/tikz_drawings | none stated | nothing |
| tikz.net | unknown (the site refused the fetch) | nothing |
| opentikz/opentikz | code MIT, figures CC0 | idea: every figure compiles as is, with one shared palette |
| nschloe/tikzplotlib | MIT | ideas: map axis keys and colours to `\definecolor`; reduce data to what the target can show |
| xinychen/awesome-latex-drawing | MIT | idea: `standalone` with a small border; data inline when small |
| xyz2tex/svg2tikz | GPL | comparison only: converting SVG paths keeps screen layout and screen fonts and loses the data, so it is not the export path |

Because nothing is reused, NOTICE and THIRD_PARTY.md need no new entry for these sources.
