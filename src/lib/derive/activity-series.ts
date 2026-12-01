/**
 * The components of a TF's activity A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t) for the activity panels: each series on
 * the RNA grid (resim/tf_series), its β-weighted term and the activity as their sum (from the engine, src/lib/resim).
 * Null means missing: a component without a series has null values, never 0.
 */
import type { TfState } from '../resim/engine'
import { seriesKey } from '../resim/engine'

/** Label of the TF-level component from its resim/tf_series source. */
export function tfLevelSeriesLabel(source: string | null | undefined): string {
  if (source === 'input1 protein') return 'TF-level X (protein, input1)'
  if (source === 'input3 mRNA fallback') return 'TF-level X (mRNA fallback, input3)'
  if (source === 'input1 phosphosite') return 'TF-level X (first site, input1)'
  return 'TF-level X (no series)'
}

export function componentLabel(component: string | null, source: string | null | undefined): string {
  return component === null ? tfLevelSeriesLabel(source) : `site ${component}${source ? '' : ' (no series)'}`
}

export interface ComponentPoint {
  tf: string
  component: string | null
  label: string
  source: string | null
  beta: number
  time: number
  /** The component's series X or S at this time (null = no series or missing). */
  series: number | null
  /** β · series (null when the component has no series or a value is missing; the engine counts a β = 0 component
   * without a series as 0, which is not drawn). */
  term: number | null
}

const val = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : null)

/** One row per component and RNA time, components in β order (TF-level first). */
export function componentPoints(state: TfState, time: ArrayLike<number>, series: Map<string, Float64Array>, sources: Map<string, string | null>): ComponentPoint[] {
  const out: ComponentPoint[] = []
  for (const c of state.components) {
    const key = seriesKey(state.tf, c.component)
    const y = series.get(key)
    const source = sources.get(key) ?? null
    const label = componentLabel(c.component, source)
    for (let k = 0; k < time.length; k++)
      out.push({ tf: state.tf, component: c.component, label, source, beta: c.beta, time: time[k], series: y ? val(y[k]) : null, term: y ? val(c.term[k]) : null })
  }
  return out
}

/** A_i(t) of a TF (null where missing). */
export function activityPoints(state: TfState, time: ArrayLike<number>): { time: number; activity: number | null }[] {
  return Array.from({ length: time.length }, (_, k) => ({ time: time[k], activity: val(state.activity[k]) }))
}
