import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { createHash } from 'node:crypto'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { objective } from '../../src/lib/resim/engine'
import { runWhatIf } from '../../src/lib/resim/whatif'
import { startParams, startRows } from '../../src/lib/derive/starts'
import { flatTargets, startObjectives } from '../../src/lib/derive/diag-checks'
import { betaSplits } from '../../src/lib/derive/starts-beta-split'
import { MemorySource } from '../../src/lib/sources/memory'
import { fixtureZip, zipSource } from './helpers'

const dec = new TextDecoder(), enc = new TextEncoder()
type Loss = Record<string, unknown> | undefined

/** The loss 5 bundle with another record of its loss (undefined: none), hashes relisted. */
async function withLoss(loss: Loss, dropFiles = false) {
  const files = Object.fromEntries(Object.entries(unzipSync(fixtureZip('v1.1/synthetic-l5'))).map(([k, v]) => [k.replace(/^[^/]+\//, ''), v]))
  const m = JSON.parse(dec.decode(files['manifest.json']))
  for (const p of ['provenance/run_config.json', 'provenance/diagnostics.json']) {
    if (dropFiles) {
      delete files[p]
      m.files = m.files.filter((f: any) => f.path !== p)
      continue
    }
    const j = JSON.parse(dec.decode(files[p]))
    if (p.includes('run_config')) j.loss = loss
    else for (const k of ['loss_version', 'penalty_scale']) { delete j[k]; if (loss && k in loss) j[k] = loss[k] }
    files[p] = enc.encode(JSON.stringify(j))
    const f = m.files.find((x: any) => x.path === p)
    f.sha256 = createHash('sha256').update(files[p]).digest('hex')
    f.bytes = files[p].byteLength
  }
  files['manifest.json'] = enc.encode(JSON.stringify(m))
  const b = await LoadedBundle.open(new MemorySource('edited', files))
  return { b, r: await loadResim(b) }
}

describe.each([['v1.1/synthetic-l5', 5], ['v1.1/synthetic-l6', 6]] as const)('penalty scale of %s', (fx, loss) => {
  it('every start: scaled objective = multistart.objective; the unscaled one is not', async () => {
    const b = await LoadedBundle.open(zipSource(fx))
    const [r, params, starts] = await Promise.all([loadResim(b), startParams(b), startRows(b)])
    expect(r.lossType).toBe(loss)
    expect(r.penalty).toMatchObject({ lossVersion: 2, reason: null })
    expect(r.penalty.scale!).toBeGreaterThan(0)
    expect(r.penalty.scale!).toBeLessThan(0.5)
    const o = startObjectives(r, params, starts)
    expect(o).toHaveLength(4)
    for (const s of o) expect(s.absDiff!, `start ${s.start}`).toBeLessThanOrEqual(1e-15)
    const wrong = startObjectives({ ...r, penalty: { ...r.penalty, scale: 1 } }, params, starts)
    for (const s of wrong) expect(s.absDiff!).toBeGreaterThan(1e-7)
  })
  it('the scale is the mean over targets of the population variance over time, and the split matches diagnostics.json', async () => {
    const b = await LoadedBundle.open(zipSource(fx))
    const r = await loadResim(b)
    const vars = r.input.targets.map((t) => {
      const y = Array.from(r.observed.get(t)!), m = y.reduce((a, v) => a + v, 0) / y.length
      return y.reduce((a, v) => a + (v - m) ** 2, 0) / y.length
    })
    expect(r.penalty.scale!).toBeCloseTo(vars.reduce((a, v) => a + v, 0) / vars.length, 14)
    const d = await b.json<Record<string, number>>('provenance/diagnostics.json')
    const w = runWhatIf(r, [])
    expect(Math.abs(w.fit!.baseline.objective.regularization - d.regularization_loss)).toBeLessThan(1e-15)
    expect(Math.abs(w.fit!.baseline.objective.data - d.data_fitting_loss)).toBeLessThan(1e-15)
  })
  it('what-if keeps the scale; the β split uses the scaled curvature', async () => {
    const r = await loadResim(await LoadedBundle.open(zipSource(fx)))
    const tf = r.input.betas[0].tf
    const w = runWhatIf(r, [{ kind: 'inhibit', tf, factor: 0.5 }])
    const betas = w.modified.input.betas.map((x) => x.beta)
    const none = new Float64Array(1)
    expect(w.fit!.modified.objective.regularization).toBe(objective(none, none, betas, loss, r.penalty.scale).regularization)
    for (const s of betaSplits(r.model, loss, r.penalty.scale)) expect(s.rho).toBe(2e-6 * r.penalty.scale!)
  })
})

describe('which scale applies', () => {
  it('TFOpt 0.2.0 (no loss_version): 1', async () => {
    const r = await loadResim(await LoadedBundle.open(zipSource('synthetic-l2')))
    expect(r.penalty).toEqual({ lossVersion: null, scale: 1, reason: null })
  })
  it('a 0.2.0 result bundled again as 1.1 (files without loss_version): 1', async () => {
    expect((await withLoss(undefined)).r.penalty).toEqual({ lossVersion: null, scale: 1, reason: null })
  })
  it.each([
    ['version 2 without a scale', { type: 5, loss_version: 2, penalty_scale: null }, false, /penalty_scale/],
    ['version 2 with a negative scale', { type: 5, loss_version: 2, penalty_scale: -1 }, false, /penalty_scale/],
    ['an unknown loss version', { type: 5, loss_version: 3, penalty_scale: 0.1 }, false, /loss_version 3/],
    ['no record files in a 1.1 bundle', undefined, true, /run_config\.json/],
  ] as const)('%s: the objective is unavailable with a reason, the data term stays', async (_, loss, drop, why) => {
    const { b, r } = await withLoss(loss as Loss, drop)
    expect(r.penalty.scale).toBeNull()
    expect(r.penalty.reason).toMatch(why)
    const [s] = startObjectives(r, await startParams(b), await startRows(b))
    expect(Number.isFinite(s.data)).toBe(true)
    expect([s.regularization, s.total, s.absDiff]).toEqual([NaN, NaN, null])
    const split = betaSplits(r.model, 5, r.penalty.scale)[0]
    expect(split.rho).toBeNaN()
    expect([split.ratio, split.setByRegulariser]).toEqual([null, false])
  })
  it('losses 0 to 4 have no penalty whatever the scale', () => {
    const o = Float64Array.from([1, 2]), p = Float64Array.from([0, 2])
    for (const l of [0, 1, 2, 3, 4]) expect(objective(o, p, [0.5], l, null).regularization).toBe(0)
    expect(flatTargets(new Map(), ['x'], 2)).toEqual(Float64Array.from([NaN, NaN]))
  })
})
