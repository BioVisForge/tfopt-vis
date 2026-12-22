import { restrictionText } from '../derive/provenance'
import { zipSync, strToU8 } from 'fflate'
import type { ExportTarget, Rendered } from '../export/render'
import { provenanceText, type Provenance } from '../export/settings'
import { fontBase64 } from '../export/fonts'
import { setVarScope } from './color'
import { modelsOf, buildFigure, standalone } from './figure'
import { preamble } from './emit'
import { mathLabel, nameLabel } from './text'
import type { PlotModel } from './model'
import type { TikzOptions, TikzPreset } from './options'
import { toCsv } from '../transforms/table'
import { NO_NAMES, type Names } from '../model/names'

/** Plain-data models of the plots a rendered panel drew. */
export function modelsFrom(t: ExportTarget, r: Rendered): PlotModel[] {
  // only the plots of this figure: a comparison section is rendered inside the whole comparison view
  const specs = r.collector.plots.filter((p) => p.body?.isConnected && r.figure.contains(p.body) && (p.body.querySelector('svg')?.getBoundingClientRect().width ?? 0) > 0)
  if (!specs.length) throw new Error(`${t.title} has no plot to export as TikZ; use CSV for its table (or PDF/SVG).`)
  setVarScope(r.host.querySelector('[data-export-root]'))
  try {
    return modelsOf(specs)
  } finally {
    setVarScope(null)
  }
}

export const stemOf = (id: string) => id.replace(/[^A-Za-z0-9]+/g, '-')

const OFL_NOTE = `PKV Sans is a subset of Noto Sans (Regular, Bold) with glyphs from Noto Sans Math.
Noto Sans and Noto Sans Math: Copyright 2022 The Noto Project Authors (https://github.com/notofonts).
Licensed under the SIL Open Font License, Version 1.1: https://openfontlicense.org
The full licence text is in THIRD_PARTY.md of tfopt-vis.
`

/** JSON that keeps NaN and ±Infinity (JSON.stringify would turn them into null, i.e. 0). */
export const stringifyModels = (m: PlotModel[]) => JSON.stringify(m, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? `#${v}` : v))
export const parseModels = (s: string): PlotModel[] => JSON.parse(s, (_, v) => (v === '#NaN' ? NaN : v === '#Infinity' ? Infinity : v === '#-Infinity' ? -Infinity : v))

export const SETTINGS_TAG = '% tfopt-vis-tikz-settings: '

/** Settings from a pasted .tex file (or its settings line), to reproduce an export. */
export function parseSettings(text: string): Partial<TikzOptions> | null {
  const line = text.split('\n').find((l) => l.startsWith(SETTINGS_TAG))
  try {
    const v = JSON.parse(line ? line.slice(SETTINGS_TAG.length) : text)
    return v && typeof v === 'object' && 'target' in v ? v : null
  } catch {
    return null
  }
}

export function tikzFiles(models: PlotModel[], t: Pick<ExportTarget, 'id' | 'title' | 'caption' | 'report'>, options: TikzOptions, preset: TikzPreset | undefined, prov: Provenance, rows: Record<string, unknown>[] = [], names: Names = NO_NAMES): Record<string, string | Uint8Array> {
  const stem = stemOf(t.id)
  const fig = buildFigure(models, options, preset, stem, t.title)
  const { layout, emitted, notes } = fig
  const header = [
    ...(prov.unverified ? ['% UNVERIFIED: a source bundle failed its integrity checks and was opened unverified'] : []),
    `% tfopt-vis PGFPlots export: ${t.title}`,
    ...(prov.restrictions?.length ? [`% ${restrictionText(prov.restrictions)}`] : []),
    `% panel_id: ${prov.panelId}`,
    `% bundle_id: ${prov.bundleIds.join(' vs ')}`,
    `% producer: ${prov.commits.join(' vs ')}`,
    `% viewer_version: ${prov.viewerVersion}`,
    `% export_date: ${prov.exportDate}`,
    `% size: ${layout.width.toFixed(1)} mm x ${layout.height.toFixed(1)} mm (${options.target}, ${layout.orientation}); fonts title ${layout.fonts.title}, labels ${layout.fonts.label}, ticks ${layout.fonts.tick}, legend ${layout.fonts.legend} pt`,
    SETTINGS_TAG + JSON.stringify(options),
    ...notes.map((n) => `% NOTE: ${n}`),
    '',
  ].join('\n')
  const caption = [mathLabel(t.caption.replace(/\n/g, ' ')), ...notes.map(nameLabel), ...(prov.unverified ? ['UNVERIFIED data.'] : []), ...(prov.restrictions?.length ? [`${restrictionText(prov.restrictions)}.`] : [])].join(' ')
  const files: Record<string, string | Uint8Array> = {
    [`${stem}.tex`]: header + emitted.picture,
    [`${stem}-standalone.tex`]: standalone(stem, layout, header),
    [`${stem}-caption.tex`]: caption + '\n',
    'README.txt': `tfopt-vis PGFPlots export: ${t.title}

  ${stem}-standalone.tex   compiles on its own:  lualatex ${stem}-standalone.tex   (or pdflatex)
  ${stem}.tex              the tikzpicture, to \\input in your paper
  ${stem}-caption.tex      caption text, with the notes on abbreviations and omitted labels
  data/                    data tables (full float64 precision; "nan" = missing, never zero) and, for very large
                           heat maps, the image of the cells
  fonts/                   PKV Sans (SIL OFL 1.1), used by the standalone file with LuaLaTeX

In your paper's preamble:
${preamble(layout)}

In the text:
  \\begin{figure}
    \\centering
    \\renewcommand{\\tovdatadir}{figures/${stem}}   % only needed if data/ holds .dat files; first \\providecommand{\\tovdatadir}{.}
    \\input{figures/${stem}/${stem}.tex}
    \\caption{\\input{figures/${stem}/${stem}-caption.tex}}
  \\end{figure}
`,
    'PROVENANCE.txt': provenanceText(prov) + '\n',
    // the plot data and the computed layout (label boxes), as used for this file
    'model.json': stringifyModels(models),
    'layout.json': JSON.stringify(layout),
    ...emitted.files,
  }
  const data = names.rows(t.report?.rows.length ? t.report.rows : rows)
  if (data.length) files[`data/${stem}.csv`] = toCsv(data, Object.keys(data[0]))
  return files
}

export function tikzZip(t: ExportTarget, r: Rendered, options: TikzOptions, preset: TikzPreset | undefined, prov: Provenance, names: Names = NO_NAMES): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [k, v] of Object.entries(tikzFiles(modelsFrom(t, r), t, options, preset, prov, r.report.rows, names))) files[k] = typeof v === 'string' ? strToU8(v) : v
  files['fonts/PKVSans-Regular.ttf'] = Uint8Array.from(atob(fontBase64.regular), (ch) => ch.charCodeAt(0))
  files['fonts/PKVSans-Bold.ttf'] = Uint8Array.from(atob(fontBase64.bold), (ch) => ch.charCodeAt(0))
  files['fonts/OFL.txt'] = strToU8(OFL_NOTE)
  return zipSync(files, { level: 6 })
}
