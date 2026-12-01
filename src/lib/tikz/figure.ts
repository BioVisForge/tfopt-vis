/** Panel plot specifications → models → layout → files of one TikZ export. Pure (no DOM). */
import type { PlotSpec } from '../plot/spec'
import { plotModels, type PlotModel } from './model'
import { layoutFigure, type FigureLayout } from './layout'
import { emitFigure, preamble, type Emitted } from './emit'
import type { TikzOptions, TikzPreset } from './options'

export interface TikzFigure {
  layout: FigureLayout
  emitted: Emitted
  /** layout and emitter notes, for the caption */
  notes: string[]
}

export const modelsOf = (specs: PlotSpec[]): PlotModel[] => specs.flatMap(plotModels)

export function buildFigure(models: PlotModel[], options: TikzOptions, preset: TikzPreset | undefined, name: string, title: string): TikzFigure {
  const layout = layoutFigure(models, options, preset, title)
  const emitted = emitFigure(models, layout, { name })
  return { layout, emitted, notes: [...layout.notes, ...emitted.notes] }
}

export function standalone(stem: string, layout: FigureLayout, header: string): string {
  return `${header}\\documentclass[border=1mm]{standalone}
\\usepackage{iftex}
\\ifluatex
  \\usepackage{fontspec}
  \\setsansfont{PKVSans-Regular.ttf}[Path=./fonts/, BoldFont=PKVSans-Bold.ttf]
\\else
  \\usepackage[T1]{fontenc}
  \\usepackage[utf8]{inputenc}
  \\usepackage{lmodern}
  \\usepackage{helvet}
\\fi
\\renewcommand{\\familydefault}{\\sfdefault}
${preamble(layout)}
\\begin{document}
\\input{${stem}.tex}
\\end{document}
`
}
