import { describe, expect, it } from 'vitest'
import { outlierLabels, residualBands } from '../../src/lib/derive/fit-gof'
import { loadTargetPoints, type TargetPoint } from '../../src/lib/derive/targets'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { zipSource } from './helpers'

const P = (key: string, time: number, obs: number | null, est: number | null): TargetPoint => ({ key, time, obs, est, resid: obs !== null && est !== null ? obs - est : null })

describe("TFOpt's goodness-of-fit bands (plotter.py:158)", () => {
  it('SD of estimated − observed, ddof 0, nulls skipped', () => {
    const pts = [P('a', 1, 0, 1), P('a', 2, 0, -1), P('b', 1, 2, 3), P('b', 2, 2, 1), P('b', 3, null, 5)]
    const b = residualBands(pts)
    expect(b.n).toBe(4)
    expect(b.sd).toBeCloseTo(1, 15)
    expect(b.d95).toBeCloseTo(1.96, 15)
    expect(b.d99).toBeCloseTo(2.576, 15)
    expect(residualBands([]).n).toBe(0)
  })
  it('labels each target once, at its own first point outside the 95 % band', () => {
    const pts = [P('a', 2, 0, 5), P('a', 1, 0, 4), P('b', 1, 0, 0.1), P('b', 3, 0, -3), P('c', 1, 0, 0)]
    expect(outlierLabels(pts, 2).map((p) => `${p.key}@${p.time}`)).toEqual(['a@1', 'b@3'])
  })
  it('on the synthetic fixture: 36 points, SD equals the std of the residuals', async () => {
    const pts = await loadTargetPoints(await LoadedBundle.open(zipSource('synthetic')))
    const r = pts.filter((p) => p.resid !== null).map((p) => p.est! - p.obs!)
    const m = r.reduce((s, x) => s + x, 0) / r.length
    const b = residualBands(pts)
    expect(b.n).toBe(36)
    expect(Math.abs(b.sd - Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / r.length))).toBeLessThan(1e-15)
  })
})
