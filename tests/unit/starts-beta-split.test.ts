import { describe, expect, it } from 'vitest'
import { jacobiEigen, project, sumZeroBasis } from '../../src/lib/derive/starts-eigen'
import { betaSplits, regulariserCurvature, transformSlope, NULL_REL } from '../../src/lib/derive/starts-beta-split'
import { nearBest, paramSpread } from '../../src/lib/derive/starts-near'
import { startParams, startRows } from '../../src/lib/derive/starts'
import { Model, seriesKey, type ModelInput, type Transform } from '../../src/lib/resim/engine'
import { loadResim } from '../../src/lib/resim/load'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { zipSource } from './helpers'

const matVec = (a: number[][], x: number[]) => a.map((r) => r.reduce((s, v, j) => s + v * x[j], 0))

describe('Jacobi eigen-solver', () => {
  it('diagonalises symmetric matrices: A v = λ v, ascending, orthonormal', () => {
    const a = [[4, 1, -2, 2], [1, 2, 0, 1], [-2, 0, 3, -2], [2, 1, -2, -1]]
    const { values, vectors } = jacobiEigen(a)
    expect(values).toEqual([...values].sort((x, y) => x - y))
    values.forEach((l, m) => matVec(a, vectors[m]).forEach((y, i) => expect(y).toBeCloseTo(l * vectors[m][i], 12)))
    for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) expect(vectors[p].reduce((s, v, i) => s + v * vectors[q][i], 0)).toBeCloseTo(p === q ? 1 : 0, 12)
    expect(values.reduce((s, v) => s + v, 0)).toBeCloseTo(4 + 2 + 3 - 1, 12)
  })
  it('known spectra: diagonal, 2 × 2, rank one', () => {
    expect(jacobiEigen([[3, 0], [0, 1]]).values).toEqual([1, 3])
    const e = jacobiEigen([[2, 1], [1, 2]])
    expect(e.values[0]).toBeCloseTo(1, 14)
    expect(e.values[1]).toBeCloseTo(3, 14)
    expect(Math.abs(e.vectors[0][0])).toBeCloseTo(Math.SQRT1_2, 14)
    const r1 = jacobiEigen([[1, 2, 3], [2, 4, 6], [3, 6, 9]]).values
    expect(r1[0]).toBeCloseTo(0, 12)
    expect(r1[1]).toBeCloseTo(0, 12)
    expect(r1[2]).toBeCloseTo(14, 12)
  })
  it('the sum-zero basis is orthonormal and orthogonal to the ones vector', () => {
    for (const k of [2, 3, 5]) {
      const q = sumZeroBasis(k)
      expect(q).toHaveLength(k - 1)
      for (let i = 0; i < k - 1; i++) {
        expect(q[i].reduce((s, v) => s + v, 0)).toBeCloseTo(0, 15)
        for (let j = 0; j < k - 1; j++) expect(q[i].reduce((s, v, n) => s + v * q[j][n], 0)).toBeCloseTo(i === j ? 1 : 0, 15)
      }
    }
    expect(project([[1, 0], [0, 3]], sumZeroBasis(2))[0][0]).toBeCloseTo(2, 15)
  })
})

const toy = (x1: number[], x2: number[], transform: Transform = 'none'): ModelInput => ({
  time: [0, 10, 20, 30],
  targets: ['G1', 'G2'],
  edges: [{ mrna: 'G1', tf: 'A', alpha: 1 }, { mrna: 'G2', tf: 'A', alpha: 0.5 }, { mrna: 'G2', tf: 'B', alpha: 0.5 }],
  betas: [{ tf: 'A', component: null, beta: 0.5 }, { tf: 'A', component: 'S_1', beta: 0.5 }, { tf: 'B', component: null, beta: 1 }],
  series: new Map([[seriesKey('A', null), Float64Array.from(x1)], [seriesKey('A', 'S_1'), Float64Array.from(x2)], [seriesKey('B', null), Float64Array.from([1, 1, 1, 1])]]),
  transform,
})

describe('β-split curvature (ms-beta-split)', () => {
  it('two identical component series: no curvature along the split → not determined by the data, and set by the regulariser under loss 5', () => {
    const m = new Model(toy([1, 2, 3, 4], [1, 2, 3, 4]))
    const [r] = betaSplits(m, 5, 1)
    expect(r.tf).toBe('A')
    expect(r.lambdaMin).toBeLessThanOrEqual(NULL_REL * r.trace)
    expect(r.notDetermined).toBe(true)
    expect(r.rho).toBe(2e-6)
    expect(r.setByRegulariser).toBe(true)
    // the least determined direction is the pure split (1, −1)/√2
    expect(Math.abs(r.direction[0])).toBeCloseTo(Math.SQRT1_2, 12)
    expect(r.direction[0] + r.direction[1]).toBeCloseTo(0, 12)
    expect(r.distEqual).toBe(0)
    // TF B has one component: skipped
    expect(betaSplits(m, 0, 1).map((x) => x.tf)).toEqual(['A'])
  })
  it('H = (2/N)·Σ (f′ α)² x xᵀ; projected onto the split for k = 2 it is (x1 − x2)² scaled', () => {
    const x1 = [1, 2, 3, 4], x2 = [2, 0, 1, 5]
    const [r] = betaSplits(new Model(toy(x1, x2)), 0, 1)
    const N = 2 * 4
    // G1 (α = 1) and G2 (α = 0.5); 'none': f′ = 1
    const w = 1 + 0.25
    const h00 = (2 / N) * w * x1.reduce((s, v) => s + v * v, 0)
    expect(r.h[0][0]).toBeCloseTo(h00, 12)
    const split = (2 / N) * w * x1.reduce((s, v, i) => s + (v - x2[i]) ** 2, 0) / 2
    expect(r.lambdaMin).toBeCloseTo(split, 12)
    expect(r.rho).toBe(0)
    expect(r.ratio).toBeNull()
    expect(r.setByRegulariser).toBe(false)
    expect(r.notDetermined).toBe(false)
  })
  it('clip drops time points with raw ≤ 0; softplus weights by sigmoid(raw)', () => {
    expect(transformSlope(-1, 'clip')).toBe(0)
    expect(transformSlope(2, 'clip')).toBe(1)
    expect(transformSlope(0, 'softplus')).toBe(0.5)
    expect(transformSlope(-5, 'none')).toBe(1)
    const neg = new Model(toy([-1, -2, -3, -4], [-2, 0, -1, -5], 'clip'))
    // every raw is negative for G1 and G2 → no data curvature at all
    expect(betaSplits(neg, 0, 1, 1)[0].trace).toBe(0)
    expect(betaSplits(neg, 0, 1, 1)[0].notDetermined).toBe(true)
    expect(regulariserCurvature(6, 1)).toBe(2e-6)
    expect(regulariserCurvature(5, 0.25)).toBe(0.5e-6)
    expect(regulariserCurvature(0, null)).toBe(0)
  })
  it('synthetic-l2 (loss 5): every TF with ≥ 2 components is determined by the data', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic-l2'))
    const r = await loadResim(b)
    expect(r.lossType).toBe(5)
    const rows = betaSplits(r.model, r.lossType, r.penalty.scale)
    expect(rows.map((x) => x.tf)).toEqual(['TFA', 'TFC'])
    for (const x of rows) {
      expect(x.rho).toBe(2e-6)
      expect(x.notDetermined, x.tf).toBe(false)
      expect(x.setByRegulariser, x.tf).toBe(false)
      expect(x.ratio!).toBeGreaterThan(10)
    }
  })
  it('near-best starts and the spread of each weight', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const [rows, params] = await Promise.all([startRows(b), startParams(b)])
    const all = nearBest(rows, 100)
    expect(all.starts.size).toBe(4)
    expect(nearBest(rows, 1e-9).starts.size).toBe(1)
    expect(nearBest(rows, 1).starts.size).toBe(2)
    const sp = paramSpread(params, all.starts, b.meta.selectedStart)
    expect(sp.length).toBe(new Set(params.map((p) => p.label)).size)
    expect(sp[0].spread!).toBeGreaterThanOrEqual(sp[sp.length - 1].spread!)
    expect(sp.every((p) => p.selected !== null)).toBe(true)
  })
})
