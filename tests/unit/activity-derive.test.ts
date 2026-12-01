import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { activityPoints, componentLabel, componentPoints } from '../../src/lib/derive/activity-series'
import { alignmentFor, alignmentRule, loadInput1, tfSeriesRowsOf } from '../../src/lib/derive/activity-alignment'
import { num, str } from '../../src/lib/transforms/table'
import { zipSource } from './helpers'

describe('activity components (act-series)', () => {
  it('terms are β·series and sum to tf_activity; the TF-level series is labelled by its source', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const rb = await loadResim(b)
    const act = await b.table('tf_activity')
    const K = str(act, 'tf'), T = num(act, 'time'), A = num(act, 'activity')
    for (const tf of ['TFA', 'TFB', 'TFC']) {
      const st = rb.model.tfs.get(tf)!
      const comps = componentPoints(st, rb.input.time, rb.input.series, rb.sources)
      const n = rb.input.time.length
      expect(comps.length).toBe(st.components.length * n)
      for (const c of comps) expect(c.term).toBeCloseTo(c.beta * c.series!, 12)
      const ap = activityPoints(st, rb.input.time)
      for (let k = 0; k < n; k++) {
        const sum = comps.filter((c) => c.time === rb.input.time[k]).reduce((s, c) => s + c.term!, 0)
        expect(ap[k].activity).toBeCloseTo(sum, 12)
        const i = Array.from({ length: act.rows }, (_, j) => j).find((j) => K[j] === tf && T[j] === rb.input.time[k])!
        expect(ap[k].activity).toBeCloseTo(A[i], 12)
      }
    }
    const lv = (tf: string) => componentPoints(rb.model.tfs.get(tf)!, rb.input.time, rb.input.series, rb.sources)[0].label
    expect(lv('TFA')).toBe('TF-level X (protein, input1)')
    expect(lv('TFC')).toBe('TF-level X (mRNA fallback, input3)')
    expect(componentLabel('S_5', 'input1 phosphosite')).toBe('site S_5')
    expect(componentLabel('S_5', null)).toBe('site S_5 (no series)')
  })
})

describe('time alignment (act-alignment)', () => {
  it('reproduces resim/tf_series from input1: copied and PCHIP points marked; mRNA fallback not aligned', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const ts = tfSeriesRowsOf(await b.table('tf_series'))
    const { rows, why } = await loadInput1(b)
    expect(why).toBeNull()
    const ms = (b.meta.config.ms_time_points as number[]).map(Number)
    const rna = (b.meta.config.time_points as number[]).map(Number)
    const a = alignmentFor('TFA', ts, rows, ms, rna, 'by_time')
    expect(a.raw.length).toBe(3 * ms.length)
    expect(a.used.length).toBe(3 * rna.length)
    expect(a.maxDiff!).toBeLessThan(1e-12)
    // 15 min is not on the MS grid (16 min is)
    expect(a.used.filter((u) => u.kind === 'interpolated (PCHIP)').map((u) => u.time)).toEqual([15, 15, 15])
    expect(a.used.find((u) => u.kind === 'copied' && u.time === 4)!.msIndex).toBe(ms.indexOf(4))
    const c = alignmentFor('TFC', ts, rows, ms, rna, 'by_time')
    expect(c.used.filter((u) => u.kind === 'input3 (RNA grid, no alignment)').length).toBe(rna.length)
    expect(c.raw.length).toBe(2 * ms.length)
    expect(alignmentRule('by_time')).toMatch(/PCHIP/)
  })
  it('without input1 the tf_series values are shown alone', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const ts = tfSeriesRowsOf(await b.table('tf_series'))
    const rna = (b.meta.config.time_points as number[]).map(Number)
    const a = alignmentFor('TFA', ts, null, null, rna, 'by_time')
    expect(a.raw).toEqual([])
    expect(a.maxDiff).toBeNull()
    expect(a.used.every((u) => u.kind === 'tf_series' && u.value === u.tfSeries)).toBe(true)
    const none = await loadInput1({ fileEntry: () => undefined, text: async () => '' })
    expect(none.rows).toBeNull()
    expect(none.why).toMatch(/not in this bundle/)
  })
  it('a missing MS value makes the whole aligned series missing (null, never 0)', () => {
    const ms = [0, 10, 20], rna = [10, 15]
    const ts = [10, 15].map((time) => ({ tf: 'T', component: null, source: 'input1 protein', time, value: null }))
    const a = alignmentFor('T', ts, [{ gene: 'T', psite: '', ms: Float64Array.from([1, NaN, 3]) }], ms, rna, 'by_time')
    expect(a.raw.map((r) => r.value)).toEqual([1, null, 3])
    expect(a.used.map((u) => u.value)).toEqual([null, null])
    expect(a.notes.join(' ')).toMatch(/missing/)
  })
})
