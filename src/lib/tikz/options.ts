/** Targets, user options and per-panel presets of the TikZ export. */
import type { ColormapName } from './colormaps'

export const TARGETS = {
  single: { label: 'Journal single column (8.5 cm)', width: 85, height: 230 },
  double: { label: 'Journal double column (17.8 cm)', width: 178, height: 230 },
  a4portrait: { label: 'A4 portrait', width: 160, height: 247 },
  a4landscape: { label: 'A4 landscape', width: 247, height: 160 },
  slide: { label: 'Slide 16:9', width: 160, height: 90 },
  custom: { label: 'Custom', width: 120, height: 90 },
} as const
export type TargetName = keyof typeof TARGETS
export type LegendPosition = 'auto' | 'inside' | 'top' | 'bottom' | 'right'
export type ColorbarPosition = 'auto' | 'right' | 'bottom'

export interface TikzOptions {
  target: TargetName
  /** custom target only (mm) */
  customWidth: number
  customHeight: number
  orientation: 'auto' | 'portrait' | 'landscape'
  basePt: 8 | 9 | 10 | 11
  /** null = computed from basePt */
  titlePt: number | null
  labelPt: number | null
  tickPt: number | null
  legendPt: number | null
  legend: LegendPosition
  /** upper bound on numeric ticks per axis; null = computed */
  xTicks: number | null
  yTicks: number | null
  /** category tick rotation in degrees; null = computed */
  xRotate: number | null
  colormap: ColormapName | 'auto'
  colorbar: ColorbarPosition
  cellLabels: 'auto' | 'never'
  title: boolean
}

export const TIKZ_DEFAULTS: TikzOptions = {
  target: 'single', customWidth: 120, customHeight: 90, orientation: 'auto', basePt: 8,
  titlePt: null, labelPt: null, tickPt: null, legendPt: null,
  legend: 'auto', xTicks: null, yTicks: null, xRotate: null, colormap: 'auto', colorbar: 'auto', cellLabels: 'auto', title: false,
}

/** A panel's tuned defaults, kept in the panel registry. */
export interface TikzPreset {
  /** plot height / width of one numeric axis box */
  aspect?: number
  /** preferred row height (mm) per y category */
  rowMm?: number
  /** side-by-side columns when the figure is at least 150 mm wide */
  columns?: number
  options?: Partial<TikzOptions>
}

export const MIN_PT = 6

export interface Fonts {
  title: number
  label: number
  tick: number
  legend: number
}

/** title > axis labels > ticks and legend, never below 6 pt. */
export function fonts(o: TikzOptions): Fonts {
  const tick = Math.max(MIN_PT, o.tickPt ?? o.basePt - 1)
  const legend = Math.max(MIN_PT, o.legendPt ?? o.basePt - 1)
  const label = Math.max(o.labelPt ?? o.basePt, tick, legend)
  const title = Math.max(o.titlePt ?? o.basePt + 1, label)
  return { title, label, tick, legend }
}

export function resolveOptions(preset: TikzPreset | undefined, user: Partial<TikzOptions> = {}): TikzOptions {
  const o = { ...TIKZ_DEFAULTS, ...preset?.options, ...user }
  if (!(o.target in TARGETS)) o.target = 'single'
  o.basePt = ([8, 9, 10, 11].includes(o.basePt) ? o.basePt : 8) as TikzOptions['basePt']
  o.customWidth = Math.min(600, Math.max(40, Number(o.customWidth) || 120))
  o.customHeight = Math.min(600, Math.max(30, Number(o.customHeight) || 90))
  return o
}
