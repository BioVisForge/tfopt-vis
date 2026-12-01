/**
 * Edited scenarios (α / β edits, TF knockouts from one target or all, inhibition, other starts, transforms) against
 * tests/reference/scenarios.json, written by TFOpt 0.2.0's own analysis functions (tests/reference/compute_reference.py).
 * Tolerance |Δ| ≤ 1e-12 · max(1, |x|); names, flags and nulls exactly; row order as TFOpt's.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { Model, fitMetrics } from '../../src/lib/resim/engine'
import { applyEdits, type Edit } from '../../src/lib/resim/scenario'
import { startParams } from '../../src/lib/derive/starts'
import { zipSource } from '../unit/helpers'

interface Scenario {
  fixture: string
  name: string
  edits: Edit[]
  renormalize_knockouts: boolean
  transform: string
  prediction: Record<string, (number | null)[]>
  activity: Record<string, (number | null)[]>
  edge_contributions: Record<string, unknown>[]
  knockout_effects: Record<string, unknown>[]
  target_dominant_regulators: Record<string, unknown>[]
  regulatory_load: Record<string, unknown>[]
  regulatory_effect_summary: Record<string, unknown>[]
  metrics: Record<string, number> | null
}
const REF = JSON.parse(readFileSync(resolve(__dirname, '../reference/scenarios.json'), 'utf8')) as { producer: string; scenarios: Scenario[] }
const TOL = 1e-12
let worst = 0

function same(what: string, x: unknown, y: unknown) {
  const nul = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  if (nul(x) || nul(y)) return expect(nul(x) && nul(y), `${what}: ${x} vs ${y}`).toBe(true)
  if (typeof x === 'number' && typeof y === 'number') {
    const err = Math.abs(x - y) / Math.max(1, Math.abs(y))
    worst = Math.max(worst, err)
    return expect(err, `${what}: ${x} vs ${y}`).toBeLessThanOrEqual(TOL)
  }
  expect(x, what).toEqual(y)
}
function sameRows(what: string, got: Record<string, unknown>[], want: Record<string, unknown>[]) {
  expect(got.length, `${what} rows`).toBe(want.length)
  want.forEach((w, i) => {
    for (const [k, y] of Object.entries(w)) same(`${what}[${i}].${k}`, got[i][k], y)
  })
}

describe('what-if scenarios match TFOpt 0.2.0 (tests/reference/scenarios.json)', () => {
  it('the reference comes from the pinned TFOpt and covers every edit kind', () => {
    expect(REF.producer).toBe('tfopt 0.2.0')
    const kinds = new Set(REF.scenarios.flatMap((s) => s.edits.map((e) => e.kind)))
    expect([...kinds].sort()).toEqual(['alpha', 'beta', 'inhibit', 'knockout', 'start', 'transform'])
  })
  it.each(REF.scenarios.map((s) => [`${s.fixture}: ${s.name}`, s] as const))('%s', async (_, s) => {
    const b = await LoadedBundle.open(zipSource(s.fixture))
    const r = await loadResim(b)
    const m = new Model(applyEdits(r.input, s.edits, await startParams(b)))
    expect(m.input.transform).toBe(s.transform)
    for (const t of m.targets) s.prediction[t.mrna].forEach((y, i) => same(`prediction ${t.mrna} ${i}`, t.prediction[i], y))
    for (const [tf, ys] of Object.entries(s.activity)) ys.forEach((y, i) => same(`activity ${tf} ${i}`, m.tfs.get(tf)!.activity[i], y))
    const edges = m.edgeContributions()
    sameRows('edge_contributions', edges as unknown as Record<string, unknown>[], s.edge_contributions)
    sameRows('knockout_effects', m.knockouts(s.renormalize_knockouts) as unknown as Record<string, unknown>[], s.knockout_effects)
    sameRows('target_dominant_regulators', m.dominance(), s.target_dominant_regulators)
    sameRows('regulatory_load', m.regulatoryLoad(edges, r.bounds), s.regulatory_load)
    sameRows('regulatory_effect_summary', m.effectSummary(), s.regulatory_effect_summary)
    if (s.metrics) {
      const obs = Float64Array.from(m.targets.flatMap((t) => Array.from(r.observed.get(t.mrna)!)))
      const pred = Float64Array.from(m.targets.flatMap((t) => Array.from(t.prediction)))
      const fm = fitMetrics(obs, pred)
      for (const [k, name] of [['SSE', 'SSE'], ['MSE', 'MSE'], ['RMSE', 'RMSE'], ['MAE', 'MAE'], ['MAPE', 'MAPE'], ['R2', 'R^2']] as const)
        same(`metrics ${name}`, fm[k], s.metrics[name])
    }
  })
})

afterAll(() => console.log(`what-if: largest relative error ${worst.toExponential(2)} over ${REF.scenarios.length} scenarios`))
