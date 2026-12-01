import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { alphaRows, alphaTargets, betaRows, betaStatus, ecdf, pressureCounts, pressureRowsOf, tfLevelLabel, vertexClass } from '../../src/lib/derive/weights-load'
import { zipSource } from './helpers'

describe('weights rows of the synthetic bundle', () => {
  it('α per edge and per target (single-driver first), with alpha_summary counts', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const a = await alphaRows(b)
    expect(a.map((r) => `${r.mrna}<${r.tf}`)).toEqual(['G1<TFA', 'G2<TFA', 'G2<TFB', 'G3<TFB', 'G3<TFC', 'G4<TFA', 'G4<TFB'])
    const t = alphaTargets(a, await b.table('alpha_summary'))
    expect(t[0]).toMatchObject({ mrna: 'G1', max: 1, n: 1, nRegulators: 1, nZero: 0 })
    for (const x of t) expect(x.sum).toBeCloseTo(1, 6)
    expect(alphaTargets(a).every((x) => x.nRegulators === null && x.nZero === null)).toBe(true)
  })
  it('β rows label the TF-level term by its source; sites keep their name', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const r = await betaRows(b)
    expect(r.map((x) => `${x.tf}:${x.label}`)).toEqual(['TFA:TF-level (protein)', 'TFA:S_10', 'TFA:T_20', 'TFB:TF-level (protein)', 'TFC:TF-level (mRNA)', 'TFC:S_5', 'TFC:Y_7'])
    expect(r.filter((x) => x.isTfLevel).length).toBe(3)
    const p = pressureRowsOf(await b.table('beta_bound_pressure'))
    const c = pressureCounts(p, r)
    expect(c.map((x) => [x.tf, x.n, x.inside, x.frac])).toEqual([['TFA', 3, 3, 0], ['TFC', 3, 3, 0], ['TFB', 1, 1, 0]])
  })
})

describe('weights helpers', () => {
  it('tfLevelLabel', () => {
    expect(tfLevelLabel('protein')).toBe('TF-level (protein)')
    expect(tfLevelLabel('mrna')).toBe('TF-level (mRNA)')
    expect(tfLevelLabel('first_site')).toBe('TF-level (first site)')
    expect(tfLevelLabel(null)).toBe('TF-level')
  })
  it('vertexClass with tolerance', () => {
    expect(vertexClass(0)).toBe('α = 0')
    expect(vertexClass(5e-9)).toBe('α = 0')
    expect(vertexClass(1 - 5e-9)).toBe('α = 1')
    expect(vertexClass(0.5)).toBe('interior')
    expect(vertexClass(5e-9, 1e-10)).toBe('interior')
  })
  it('betaStatus: bounds, flags, missing', () => {
    const r = { lower: -4, upper: 4 }
    expect(betaStatus({ ...r, beta: NaN })).toBe('missing')
    expect(betaStatus({ ...r, beta: 4 })).toBe('at a bound')
    expect(betaStatus({ ...r, beta: -4 })).toBe('at a bound')
    expect(betaStatus({ ...r, beta: 5 })).toBe('outside bounds')
    expect(betaStatus({ ...r, beta: -0.5 })).toBe('negative')
    expect(betaStatus({ ...r, beta: 0.5 })).toBe('positive')
    expect(betaStatus({ ...r, beta: 0.5 }, { atBound: true, outside: false })).toBe('at a bound')
    expect(betaStatus({ ...r, beta: 4 }, { atBound: false, outside: false })).toBe('positive')
  })
  it('pressureCounts splits at-bound β into lower / upper by the TF bounds', () => {
    const betas = [{ tf: 'T', component: null, source: 'protein', label: '', isTfLevel: true, beta: 0, lower: -4, upper: 4 }]
    const c = pressureCounts(
      [
        { tf: 'T', psite: null, beta: -4, atBound: true, outside: false },
        { tf: 'T', psite: 'a', beta: 4, atBound: true, outside: false },
        { tf: 'T', psite: 'b', beta: 9, atBound: false, outside: true },
        { tf: 'T', psite: 'c', beta: 1, atBound: false, outside: false },
      ],
      betas,
    )
    expect(c).toEqual([{ tf: 'T', n: 4, lower: 1, upper: 1, outside: 1, inside: 1, frac: 0.75 }])
  })
  it('ecdf drops missing values and steps to 1', () => {
    expect(ecdf([0.5, NaN, 0])).toEqual([{ x: 0, p: 0 }, { x: 0, p: 0.5 }, { x: 0.5, p: 0.5 }, { x: 0.5, p: 1 }])
    expect(ecdf([])).toEqual([])
  })
})
