import { describe, expect, it } from 'vitest'
import { Model, applyTransform, objective, r2, seriesKey, windows, type ModelInput } from '../../src/lib/resim/engine'
import { npSum, trapezoid } from '../../src/lib/resim/numpy'
import { applyEdits } from '../../src/lib/resim/scenario'
import { alignToRna, parseCsv, pchip } from '../../src/lib/resim/align'

const base = (): ModelInput => ({
  time: [0, 10, 30],
  targets: ['G1', 'G2'],
  edges: [{ mrna: 'G1', tf: 'A', alpha: 1 }, { mrna: 'G2', tf: 'A', alpha: 0.6 }, { mrna: 'G2', tf: 'B', alpha: 0.4 }],
  betas: [{ tf: 'A', component: null, beta: 0.7 }, { tf: 'A', component: 'S_1', beta: 0.3 }, { tf: 'B', component: null, beta: 1 }],
  series: new Map([[seriesKey('A', null), Float64Array.from([1, 2, 3])], [seriesKey('A', 'S_1'), Float64Array.from([1, 0, -1])], [seriesKey('B', null), Float64Array.from([-2, -1, 0])]]),
  transform: 'clip',
})

describe('engine null rules (TFOpt: a missing series is allowed only with β = 0)', () => {
  it('activity and contributions', () => {
    const m = new Model(base())
    const close = (a: ArrayLike<number>, b: number[]) => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, 14))
    close(m.tfs.get('A')!.activity, [1, 1.4, 1.8])
    close(m.targets[1].raw, [0.6 - 0.8, 0.84 - 0.4, 1.08])
    expect(m.targets[1].prediction[0]).toBe(0) // clip
    expect(m.predictionCheck()[1]).toMatchObject({ negative: true, negative_points: 1 })
  })
  it('a required component without a series makes the TF and its targets null, never 0', () => {
    const inp = base()
    inp.series.delete(seriesKey('A', 'S_1'))
    const m = new Model(inp)
    expect(m.tfs.get('A')!.complete).toBe(false)
    expect(Array.from(m.tfs.get('A')!.activity).every(Number.isNaN)).toBe(true)
    expect(m.targets.every((t) => !t.complete)).toBe(true)
    expect(m.knockouts().every((k) => Number.isNaN(k.delta_auc))).toBe(true)
    expect(m.effectSummary()[0]).toMatchObject({ complete: false, n_missing_signals: 1 })
  })
  it('a missing series with β = 0 is allowed; α = 0 gives a zero contribution even without activity', () => {
    const inp = base()
    inp.series.delete(seriesKey('A', 'S_1'))
    inp.betas[1].beta = 0
    expect(new Model(inp).tfs.get('A')!.complete).toBe(true)
    const inp2 = base()
    inp2.series.delete(seriesKey('B', null))
    inp2.edges[2].alpha = 0
    const m2 = new Model(inp2)
    expect(m2.targets[1].complete).toBe(true)
    expect(Array.from(m2.targets[1].contributions[1])).toEqual([0, 0, 0])
  })
})

describe('numerics as NumPy / SciPy', () => {
  it('pairwise sum, trapezoid, windows, transforms', () => {
    expect(npSum([1e16, 1, -1e16, 1, 1, 1, 1, 1, 1])).toBe(((1e16 + 1) + (-1e16 + 1)) + ((1 + 1) + (1 + 1)) + 1)
    expect(trapezoid([1, 3], [0, 2])).toBe(4)
    expect(windows(9)).toEqual({ early: [0, 1, 2], middle: [3, 4, 5], late: [6, 7, 8] })
    expect(windows(4)).toEqual({ early: [0, 1, 2], middle: [], late: [3] })
    expect(Array.from(applyTransform(Float64Array.from([-1, 0, 2, NaN]), 'clip'))).toEqual([0, 0, 2, NaN])
    expect(applyTransform(Float64Array.from([0]), 'softplus')[0]).toBeCloseTo(Math.log(2), 15)
    expect(applyTransform(Float64Array.from([800]), 'softplus')[0]).toBe(800)
  })
  it('objective: loss types and the regulariser of loss 5', () => {
    const o = Float64Array.from([1, 2]), p = Float64Array.from([0, 2])
    expect(objective(o, p, [0.5, 0.5], 0, 1)).toEqual({ data: 0.5, regularization: 0, total: 0.5 })
    expect(objective(o, p, [0.5, -0.5], 5, 1).regularization).toBeCloseTo(1e-6 * 1 + 1e-6 * 0.5, 20)
    expect(objective(o, p, [], 1, 1).data).toBe(0.5)
    expect(r2(Float64Array.from([1, 2, 3]), Float64Array.from([1, 2, 3]))).toBe(1)
    expect(Number.isNaN(r2(Float64Array.from([1, 1]), Float64Array.from([1, 1])))).toBe(true)
  })
  it('PCHIP is monotone and exact at the knots; a missing MS value blanks the aligned series', () => {
    const x = [0, 1, 2, 4], y = [0, 1, 1, 3]
    expect(pchip(x, y, 2)).toBe(1)
    expect(pchip(x, y, 1.5)).toBe(1) // flat between equal neighbours
    const a = alignToRna([0, 1, 2, 3], [0, 1, 2, 4], [1, 3])
    expect(a.interpolated).toEqual([false, true])
    expect(alignToRna([0, NaN, 2, 3], [0, 1, 2, 4], [1, 3]).values.every(Number.isNaN)).toBe(true)
    expect(parseCsv('a,"b,c"\n1,"x""y"\n')).toEqual([['a', 'b,c'], ['1', 'x"y']])
  })
})

describe('scenario edits', () => {
  it('renormalise, knockout everywhere, inhibit', () => {
    const e = applyEdits(base(), [{ kind: 'alpha', mrna: 'G2', tf: 'A', value: 0.2, renormalize: true }]).edges
    e.map((x) => x.alpha).forEach((v, i) => expect(v).toBeCloseTo([1, 0.2, 0.8][i], 15))
    const k = applyEdits(base(), [{ kind: 'knockout', tf: 'A', mrna: null, renormalize: true }]).edges
    expect(k.map((x) => x.alpha)).toEqual([0, 0, 1])
    const i = applyEdits(base(), [{ kind: 'inhibit', tf: 'A', factor: 0.5 }]).betas
    expect(i.map((x) => x.beta)).toEqual([0.35, 0.15, 1])
  })
})
