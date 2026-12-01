import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { startParams, startRows } from '../../src/lib/derive/starts'
import { dominanceAcrossStarts } from '../../src/lib/derive/starts-dominance'
import { loadResim } from '../../src/lib/resim/load'
import { num, str } from '../../src/lib/transforms/table'
import { zipSource } from './helpers'

describe('dominant TF across starts (ms-dominance)', () => {
  it('the selected start reproduces target_dominant_regulators on every fixture', async () => {
    for (const fx of ['synthetic', 'synthetic-none', 'synthetic-softplus', 'synthetic-l2']) {
      const b = await LoadedBundle.open(zipSource(fx))
      const [r, rows, params, t] = await Promise.all([loadResim(b), startRows(b), startParams(b), b.table('target_dominant_regulators')])
      const { cells, agree } = dominanceAcrossStarts(r.input, params, rows)
      expect(cells).toHaveLength(rows.length * r.input.targets.length)
      const M = str(t, 'mrna'), D = str(t, 'dominant_overall'), S = num(t, 'dominant_overall_share')
      const sel = cells.filter((c) => c.selected)
      expect(sel).toHaveLength(t.rows)
      for (let i = 0; i < t.rows; i++) {
        const c = sel.find((x) => x.mrna === M[i])!
        expect(c.tf, `${fx} ${M[i]}`).toBe(D[i])
        if (Number.isFinite(S[i])) expect(c.share!).toBeCloseTo(S[i], 12)
        else expect(c.share).toBeNull()
      }
      for (const a of agree) {
        expect(a.agreement).not.toBeNull()
        expect(a.agreement!).toBeGreaterThan(0)
        expect(a.agreement!).toBeLessThanOrEqual(1)
      }
    }
  })
})
