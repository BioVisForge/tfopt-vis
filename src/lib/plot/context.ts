import { getContext, setContext, onDestroy } from 'svelte'
import { NO_NAMES, type Names } from '../model/names'
import { FigureCollector, type MarkKind, type MarkSpec, type PlotSpec } from './spec'

/** Export mode: set by the offscreen export host. */
export interface ExportMode {
  active: true
  /** Canvas layers with at most this many elements are re-rendered as SVG (vector). */
  vectorMax: number
  /** Pixel ratio for layers that stay raster (export dpi / 96). */
  pixelRatio: number
  /** "Export current view": the panel's zoomed plots, by zoom key (decision 0006, pan-zoom.md) */
  views?: Map<string, import('./zoom/views').PlotViews>
}

const EXPORT = Symbol('tov-export')
const COLLECT = Symbol('tov-collector')
const PLOT = Symbol('tov-plot')
const NAMES = Symbol('tov-names')

/** Canvas layers above this many elements are rasterised in vector exports (measured, docs/decisions/0002). */
export const VECTOR_MAX = 50_000

export function setExportMode(m: ExportMode) {
  setContext(EXPORT, m)
}
export function getExportMode(): ExportMode | undefined {
  return getContext(EXPORT)
}
export function setCollector(c: FigureCollector) {
  setContext(COLLECT, c)
}
export function getCollector(): FigureCollector | undefined {
  return getContext(COLLECT)
}

/** Gene symbols for the text drawn below this component (a getter: the active bundle can change). */
export function setNames(names: () => Names) {
  setContext(NAMES, names)
}
export function getNames(): () => Names {
  return getContext<(() => Names) | undefined>(NAMES) ?? (() => NO_NAMES)
}

/** Tick formats made by `nameOptions`: TikZ uses them for its category labels. */
export const nameFormats = new WeakSet<object>()

/** Plot options with ids replaced by their labels in titles, axis labels and band ticks; the domains keep the ids. */
export function nameOptions(o: Record<string, any>, names: Names): Record<string, any> {
  if (names.empty) return o
  const out = { ...o }
  for (const k of ['title', 'subtitle', 'caption']) if (typeof o[k] === 'string') out[k] = names.text(o[k])
  for (const k of ['x', 'y', 'fx', 'fy']) {
    const a = o[k]
    if (!a || typeof a !== 'object') continue
    const b = { ...a }
    if (typeof a.label === 'string') b.label = names.text(a.label)
    if (a.type === 'band' && a.domain?.some((d: unknown) => typeof d === 'string' && names.text(d) !== d)) {
      b.tickFormat = (d: unknown, ...rest: unknown[]) => names.text(String(typeof a.tickFormat === 'function' ? a.tickFormat(d, ...rest) : d))
      nameFormats.add(b.tickFormat)
    }
    out[k] = b
  }
  return out
}

export function registerPlot(options: () => Record<string, any>): PlotSpec | undefined {
  const c = getCollector()
  if (!c) return undefined
  const p = c.add(options)
  setContext(PLOT, p)
  onDestroy(() => c.remove(p))
  return p
}

export function registerMark(kind: MarkKind, props: () => Record<string, any>, glyph?: string) {
  const p = getContext<PlotSpec | undefined>(PLOT)
  if (!p) return
  const m: MarkSpec = { kind, props, glyph }
  p.marks.push(m)
  onDestroy(() => {
    p.marks = p.marks.filter((x) => x !== m)
  })
}

/** Canvas decision for a mark: on screen as requested; in export mode vector unless too large. */
export function useCanvas(requested: unknown, n: number): boolean {
  const e = getExportMode()
  if (!requested) return false
  if (e) return n > e.vectorMax
  return true
}
