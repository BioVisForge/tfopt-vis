import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { koMatrix, koRows } from '../../src/lib/derive/control-ko'
import { loadResim } from '../../src/lib/resim/load'
import { zipSource } from './helpers'

describe('knockout effects (ko-*)', () => {
  it('rows equal the engine recomputation (fixed parameters, no refit)', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic-none'))
    const [rows, r] = await Promise.all([koRows(b), loadResim(b)])
    const eng = r.model.knockouts()
    expect(rows).toHaveLength(eng.length)
    rows.forEach((k, i) => {
      expect(k.mrna).toBe(eng[i].mrna)
      expect(k.tf).toBe(eng[i].tf)
      expect(k.dAuc!).toBeCloseTo(eng[i].delta_auc, 8)
      expect(k.peak!).toBeCloseTo(eng[i].peak_effect, 10)
    })
  })
  it('TF × target grid: every (TF, target) cell, empty without an edge, ordered by Σ|effect|', () => {
    const cells = koMatrix([
      { mrna: 'G1', tf: 'A', effect: 3 }, { mrna: 'G2', tf: 'A', effect: -1 }, { mrna: 'G2', tf: 'B', effect: 0.5 }, { mrna: 'G3', tf: 'B', effect: null },
    ])
    expect(cells).toHaveLength(4)
    expect(cells.find((c) => c.tf === 'B' && c.mrna === 'G1')).toMatchObject({ effect: null, selected: false })
    expect(cells.filter((c) => c.tf_order === 0).every((c) => c.tf === 'A')).toBe(true)
    expect(cells.filter((c) => c.target_order === 0).every((c) => c.mrna === 'G1')).toBe(true)
    expect(koMatrix([{ mrna: 'G1', tf: 'A', effect: null }])).toEqual([])
    expect(koMatrix([{ mrna: 'G1', tf: 'A', effect: 1 }, { mrna: 'G2', tf: 'A', effect: 2 }, { mrna: 'G3', tf: 'A', effect: 3 }], { topPos: 1, topNeg: 1 }).map((c) => c.mrna)).toEqual(['G3', 'G1'])
  })
})
