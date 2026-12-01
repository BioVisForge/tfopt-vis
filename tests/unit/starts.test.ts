import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { checkParameterOrder, checkStartArray, startParams, startRows } from '../../src/lib/derive/starts'
import { overviewFacts } from '../../src/lib/derive/overview'
import { zipSource } from './helpers'

describe('multistart and parameter vectors', () => {
  it('rows per start merge multistart and convergence; exactly one selected', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const rows = await startRows(b)
    expect(rows).toHaveLength(4)
    expect(rows.filter((r) => r.selected)).toHaveLength(1)
    expect(rows.find((r) => r.selected)!.start).toBe(b.meta.selectedStart)
    for (const r of rows) {
      expect(r.rank).not.toBeNull()
      expect(r.kktPassed).not.toBeNull()
      expect(typeof r.kktStationarity).toBe('number')
    }
  })
  it("TFOpt's parameter labels reproduce manifest.parameter_order_sha256 (Observed order, padding, TF-level β)", async () => {
    for (const name of ['synthetic', 'synthetic-none', 'synthetic-softplus', 'synthetic-l2']) {
      const r = await checkParameterOrder(await LoadedBundle.open(zipSource(name)))
      expect(r.ok, name).toBe(true)
    }
    const r = await checkParameterOrder(await LoadedBundle.open(zipSource('synthetic')))
    expect(r.labels.slice(0, 3)).toEqual(['alpha G1 TFA', 'alpha G1 padding', 'alpha G2 TFA'])
    expect(r.labels).toContain('beta TFC TF')
    expect(r.labels).toHaveLength(15)
  })
  it('multistart_params.npy equals multistart_parameters; a changed value is reported', async () => {
    const ok = await checkStartArray(await LoadedBundle.open(zipSource('synthetic')))
    expect(ok).toEqual({ ok: true, message: null })
    const bad = await checkStartArray(await LoadedBundle.open(zipSource('variants/params-mismatch')))
    expect(bad!.ok).toBe(false)
    expect(bad!.message).toMatch(/start 0, α G1 ← TFA/)
    const params = await startParams(await LoadedBundle.open(zipSource('synthetic')))
    expect(params.filter((p) => p.start === 0)).toHaveLength(14) // 7 α (8 slots, G1 padded) + 7 β
  })
})

describe('overview facts', () => {
  it('counts and checks of the synthetic run', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const f = await overviewFacts(b)
    expect(f.targets).toBe(4)
    expect(f.tfs).toBe(3)
    expect(f.edges).toBe(7)
    expect(f.betas).toBe(7)
    expect(f.timePoints).toBe(9)
    expect(f.sources).toEqual({ protein: 2, mrna: 1 })
    expect(f.starts).toBe(4)
    expect(f.startsAccepted).toBe(4)
    expect(f.constraints!.passed).toBe(f.constraints!.total)
    expect(f.kkt!.passed).toBe(4)
    expect(f.reconstruction).toEqual({ passed: 4, total: 4 })
    expect(f.negative).toEqual({ flagged: 0, total: 4 })
    expect(f.r2).toBeGreaterThan(0.999)
    expect(f.parameterOrderOk).toBe(true)
    expect(f.startArray).toEqual({ ok: true, message: null })
    expect(f.metrics.some((m) => m.text === 'clip')).toBe(true)
  })
})
