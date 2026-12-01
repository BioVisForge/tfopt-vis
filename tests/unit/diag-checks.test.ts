import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { startParams, startRows } from '../../src/lib/derive/starts'
import { startObjectives, viewerReconstruction } from '../../src/lib/derive/diag-checks'
import { rows } from '../../src/lib/transforms/table'
import { zipSource } from './helpers'

describe.each(['synthetic', 'synthetic-none', 'synthetic-softplus', 'synthetic-l2'])('diagnostics recomputed on %s', (fx) => {
  it('every start: data + regulariser = multistart.objective (1e-12 relative)', async () => {
    const b = await LoadedBundle.open(zipSource(fx))
    const [r, params, starts] = await Promise.all([loadResim(b), startParams(b), startRows(b)])
    const o = startObjectives(r, params, starts)
    expect(o.length).toBe(4)
    for (const s of o) {
      expect(s.total).toBe(s.data + s.regularization)
      expect(s.absDiff!).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(s.bundle!)))
      if (r.lossType === 5) expect(s.regularization).toBeGreaterThan(0)
      else expect(s.regularization).toBe(0)
    }
    expect(o.filter((s) => s.selected).map((s) => s.start)).toEqual([b.meta.selectedStart])
  })
  it('engine Estimated reproduces tables/estimated per target', async () => {
    const b = await LoadedBundle.open(zipSource(fx))
    const r = await loadResim(b)
    const v = viewerReconstruction(r)
    expect(v.map((x) => x.mrna)).toEqual(['G1', 'G2', 'G3', 'G4'])
    const tol = new Map(rows(await b.table('reconstruction')).map((x) => [x.mrna, Number(x.tolerance)]))
    for (const x of v) {
      expect(x.nullMismatch).toBe(0)
      expect(x.maxAbsError!).toBeLessThanOrEqual(tol.get(x.mrna)!)
    }
  })
})
