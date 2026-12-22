/**
 * Read the model input of the engine from a bundle: α, β, resim/tf_series, resim/model.json and the target order of
 * tables/observed. Adapted from kinopt-vis src/lib/resim/load.ts (see NOTICE).
 */
import type { LoadedBundle } from '../model/bundle'
import { num, str } from '../transforms/table'
import { Model, seriesKey, type ModelInput, type Transform } from './engine'
import { loadPenalty, type Penalty } from './penalty'
import { observedOrder } from '../derive/starts'

export interface ResimBundle {
  input: ModelInput
  transform: Transform
  model: Model
  /** Source of each component's series (resim/tf_series `source`; null = no series). */
  sources: Map<string, string | null>
  /** Observed and the bundle's Estimated per target on the RNA grid (NaN = missing). */
  observed: Map<string, Float64Array>
  estimated: Map<string, Float64Array>
  bounds: { lower: number; upper: number }
  lossType: number
  /** Scale of the β penalty (losses 5 and 6). */
  penalty: Penalty
  /** Problems found (e.g. tf_series times differ from manifest.config.time_points). */
  notes: string[]
}

const cache = new WeakMap<object, Promise<ResimBundle>>()

export function canResim(b: LoadedBundle): boolean {
  return b.hasTable('edge_weights') && b.hasTable('regulator_weights') && b.hasTable('tf_series') && !!b.fileEntry('resim/model.json')
}

/** Tidy (mrna, time, value) table → series per target on `time`. */
export async function seriesOf(b: LoadedBundle, table: string, time: number[]): Promise<Map<string, Float64Array>> {
  const t = await b.table(table)
  const M = str(t, 'mrna'), T = num(t, 'time'), V = num(t, 'value')
  const ti = new Map(time.map((x, i) => [x, i]))
  const out = new Map<string, Float64Array>()
  for (let i = 0; i < t.rows; i++) {
    const y = out.get(M[i]!) ?? out.set(M[i]!, new Float64Array(time.length).fill(NaN)).get(M[i]!)!
    const k = ti.get(T[i])
    if (k !== undefined) y[k] = V[i]
  }
  return out
}

export function loadResim(b: LoadedBundle): Promise<ResimBundle> {
  let p = cache.get(b)
  if (!p) {
    p = (async () => {
      const [ew, rw, ts, obs, model] = await Promise.all([b.table('edge_weights'), b.table('regulator_weights'), b.table('tf_series'), b.table('observed'), b.json<{ transform?: string }>('resim/model.json')])
      const notes: string[] = []
      const TT = num(ts, 'time')
      const time = [...new Set(Array.from(TT))].sort((a, c) => a - c)
      const cfg = b.meta.config.time_points
      if (Array.isArray(cfg) && (cfg.length !== time.length || cfg.some((t, i) => Math.abs(Number(t) - time[i]) > 1e-12)))
        notes.push(`resim/tf_series times (${time.join(', ')}) differ from manifest.config.time_points (${cfg.join(', ')}).`)
      const ti = new Map(time.map((t, i) => [t, i]))
      const series = new Map<string, Float64Array>()
      const sources = new Map<string, string | null>()
      const K = str(ts, 'tf'), C = str(ts, 'component'), S = str(ts, 'source'), V = num(ts, 'value')
      for (let i = 0; i < ts.rows; i++) {
        const key = seriesKey(K[i]!, C[i])
        sources.set(key, S[i])
        // a component without a series has source null (bundle/build.py): it is not a series
        if (S[i] === null) continue
        const y = series.get(key) ?? series.set(key, new Float64Array(time.length).fill(NaN)).get(key)!
        y[ti.get(TT[i])!] = V[i]
      }
      const EM = str(ew, 'mrna'), ET = str(ew, 'tf'), A = num(ew, 'alpha')
      const edges = Array.from({ length: ew.rows }, (_, i) => ({ mrna: EM[i]!, tf: ET[i]!, alpha: A[i] }))
      const RT = str(rw, 'tf'), RC = str(rw, 'component'), B = num(rw, 'beta')
      const betas = Array.from({ length: rw.rows }, (_, i) => ({ tf: RT[i]!, component: RC[i], beta: B[i] }))
      const transform = (model.transform ?? b.meta.modelVariant ?? 'clip') as Transform
      const input: ModelInput = { time, targets: observedOrder(obs), edges, betas, series, transform }
      const c = b.meta.config
      const lossType = Number(c.loss_type ?? 0)
      const penalty = await loadPenalty(b, lossType)
      return {
        input, transform, model: new Model(input), sources,
        observed: await seriesOf(b, 'observed', time), estimated: await seriesOf(b, 'estimated', time),
        bounds: { lower: Number(c.lower_bound ?? -4), upper: Number(c.upper_bound ?? 4) },
        lossType, penalty, notes: penalty.reason ? [...notes, penalty.reason] : notes,
      }
    })()
    cache.set(b, p)
  }
  return p
}
