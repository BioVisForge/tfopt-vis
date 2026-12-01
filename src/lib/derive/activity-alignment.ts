/**
 * How a TF's input1 series (MS grid) were taken at the RNA times (`act-alignment`): the raw MS-grid values, the values
 * the model used at the RNA times (copied where the MS grid has the time, PCHIP otherwise: src/lib/resim/align.ts) and
 * the run's resim/tf_series values to check them against. The mRNA-fallback TF-level series is on the RNA grid already
 * (input3, no alignment). Null means missing, never 0.
 */
import type { LoadedBundle } from '../model/bundle'
import type { Table } from '../model/types'
import { num, str } from '../transforms/table'
import { alignToRna, readInput1, type Alignment, type Input1Row } from '../resim/align'
import { componentLabel } from './activity-series'

export type UsedKind = 'copied' | 'interpolated (PCHIP)' | 'input3 (RNA grid, no alignment)' | 'tf_series'

export interface RawPoint {
  component: string | null
  label: string
  time: number
  value: number | null
}
export interface UsedPoint {
  component: string | null
  label: string
  time: number
  /** Value the model used at this RNA time (recomputed from input1, or tf_series when not recomputable). */
  value: number | null
  kind: UsedKind
  /** Index of the copied MS column (null when interpolated or not from input1). */
  msIndex: number | null
  /** resim/tf_series value of the run. */
  tfSeries: number | null
}

export interface TfSeriesRow {
  tf: string
  component: string | null
  source: string | null
  time: number
  value: number | null
}

export function tfSeriesRowsOf(t: Table): TfSeriesRow[] {
  const T = str(t, 'tf'), C = str(t, 'component'), S = str(t, 'source'), X = num(t, 'time'), V = num(t, 'value')
  return Array.from({ length: t.rows }, (_, i) => ({ tf: T[i]!, component: C[i], source: S[i], time: X[i], value: Number.isFinite(V[i]) ? V[i] : null }))
}

export interface AlignmentResult {
  raw: RawPoint[]
  used: UsedPoint[]
  /** Largest |recomputed − tf_series| over the input1 components (null when nothing was recomputed). */
  maxDiff: number | null
  notes: string[]
}

const val = (x: number) => (Number.isFinite(x) ? x : null)

/**
 * The alignment of one TF's components. `input1` null = provenance/inputs/input1.csv not in the bundle (or unusable):
 * the tf_series values are returned alone. `ms` and `rna` are manifest.config.ms_time_points and .time_points.
 */
export function alignmentFor(tf: string, tfSeries: TfSeriesRow[], input1: Input1Row[] | null, ms: number[] | null, rna: number[], alignment: Alignment): AlignmentResult {
  const raw: RawPoint[] = []
  const used: UsedPoint[] = []
  const notes: string[] = []
  let maxDiff: number | null = null
  const rows = tfSeries.filter((r) => r.tf === tf)
  const comps: { component: string | null; source: string | null }[] = []
  for (const r of rows) if (!comps.some((c) => c.component === r.component)) comps.push({ component: r.component, source: r.source })
  const usable = !!input1 && !!ms && ms.length > 0
  for (const c of comps) {
    const label = componentLabel(c.component, c.source)
    const own = rows.filter((r) => r.component === c.component).sort((a, b) => a.time - b.time)
    if (c.source === null) {
      notes.push(`${label}: no series in the run (β must be 0).`)
      continue
    }
    const fromInput1 = c.source.startsWith('input1')
    if (!fromInput1) {
      for (const r of own) used.push({ component: c.component, label, time: r.time, value: r.value, kind: 'input3 (RNA grid, no alignment)', msIndex: null, tfSeries: r.value })
      continue
    }
    // the TF-level series from input1 is the protein row ('' psite); legacy first_site uses the TF's first site
    const psite = c.component ?? (c.source === 'input1 protein' ? '' : null)
    const row = usable && psite !== null ? input1!.find((x) => x.gene === tf && x.psite === psite) : undefined
    if (!row || row.ms.length !== ms!.length) {
      if (usable) notes.push(`${label}: ${row ? `input1 has ${row.ms.length} values, the MS grid ${ms!.length}` : 'row not found in input1'}; tf_series values shown.`)
      for (const r of own) used.push({ component: c.component, label, time: r.time, value: r.value, kind: 'tf_series', msIndex: null, tfSeries: r.value })
      continue
    }
    for (let k = 0; k < ms!.length; k++) raw.push({ component: c.component, label, time: ms![k], value: val(row.ms[k]) })
    let a: ReturnType<typeof alignToRna>
    try {
      a = alignToRna(row.ms, ms!, rna, alignment)
    } catch (e) {
      notes.push(`${label}: ${(e as Error).message}; tf_series values shown.`)
      for (const r of own) used.push({ component: c.component, label, time: r.time, value: r.value, kind: 'tf_series', msIndex: null, tfSeries: r.value })
      continue
    }
    if (a.missing) notes.push(`${label}: a value is missing on the MS grid, so the whole aligned series is missing (as TFOpt).`)
    const ts = new Map(own.map((r) => [r.time, r.value]))
    rna.forEach((t, k) => {
      const v = val(a.values[k])
      const s = ts.get(t) ?? null
      if (v !== null && s !== null) maxDiff = Math.max(maxDiff ?? 0, Math.abs(v - s))
      used.push({ component: c.component, label, time: t, value: v, kind: a.interpolated[k] ? 'interpolated (PCHIP)' : 'copied', msIndex: a.interpolated[k] || a.msIndex[k] < 0 ? null : a.msIndex[k], tfSeries: s })
    })
  }
  return { raw, used, maxDiff, notes }
}

/** The run's alignment rule in words. */
export function alignmentRule(alignment: string | null): string {
  if (alignment === 'legacy_position') return 'ms_alignment = legacy_position: the last len(RNA) MS columns are taken in order, whatever their times.'
  return `ms_alignment = ${alignment ?? 'by_time (not recorded; TFOpt’s default)'}: an input1 value is copied where the MS grid has the RNA time, otherwise PCHIP over the whole MS grid gives it (scipy PchipInterpolator).`
}

export const INPUT1 = 'provenance/inputs/input1.csv'

/** input1 of the run (provenance copy), or null with the reason. */
export async function loadInput1(b: Pick<LoadedBundle, 'fileEntry' | 'text'>): Promise<{ rows: Input1Row[] | null; why: string | null }> {
  if (!b.fileEntry(INPUT1)) return { rows: null, why: `${INPUT1} is not in this bundle (TFOpt copies inputs up to 50 MB)` }
  try {
    return { rows: readInput1(await b.text(INPUT1)), why: null }
  } catch (e) {
    return { rows: null, why: `${INPUT1} could not be read (${(e as Error)?.message ?? String(e)})` }
  }
}
