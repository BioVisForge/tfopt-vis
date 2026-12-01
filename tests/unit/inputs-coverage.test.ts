import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { degrees, excludedEdges, provenanceInputs, readInput4, tfAvailability } from '../../src/lib/derive/inputs-coverage'
import { zipSource } from './helpers'

describe('inputs & coverage on the synthetic fixture', () => {
  it('degrees, the excluded input4 edge (TFD → G4) and per-TF availability', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const [ew, rw, ts] = await Promise.all([b.table('edge_weights'), b.table('regulator_weights'), b.table('tf_series')])
    const d = degrees(ew)
    expect(d.perTarget).toEqual([{ mrna: 'G1', tfs: 1 }, { mrna: 'G2', tfs: 2 }, { mrna: 'G3', tfs: 2 }, { mrna: 'G4', tfs: 2 }])
    expect(d.perTf).toEqual([{ tf: 'TFA', targets: 3 }, { tf: 'TFB', targets: 3 }, { tf: 'TFC', targets: 1 }])
    const p = await provenanceInputs(b)
    expect(p.notes).toEqual([])
    expect(p.input4!.length).toBe(8)
    expect(excludedEdges(p.input4!, ew)).toEqual([{ tf: 'TFD', mrna: 'G4' }])
    const a = tfAvailability(rw, ew, ts, p.input1, p.input3, p.input4)
    const by = Object.fromEntries(a.map((x) => [x.tf, x]))
    expect(Object.keys(by)).toEqual(['TFA', 'TFB', 'TFC', 'TFD'])
    expect(by.TFA).toMatchObject({ protein: true, sites: 2, mrna: false, inModel: true, tfLevelSource: 'protein', seriesSource: 'input1 protein', sitesUsed: 2, targets: 3, input4Targets: 3 })
    expect(by.TFB).toMatchObject({ protein: true, sites: 0, tfLevelSource: 'protein', sitesUsed: 0 })
    expect(by.TFC).toMatchObject({ protein: false, sites: 2, mrna: true, tfLevelSource: 'mrna', seriesSource: 'input3 mRNA fallback', sitesUsed: 2 })
    expect(by.TFD).toMatchObject({ protein: false, sites: 0, mrna: false, inModel: false, tfLevelSource: null, targets: 0, input4Targets: 1 })
  })
  it('without provenance inputs only the tables are used (null = not known)', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const [ew, rw] = await Promise.all([b.table('edge_weights'), b.table('regulator_weights')])
    const a = tfAvailability(rw, ew, null, null, null, null)
    expect(a.map((x) => x.tf)).toEqual(['TFA', 'TFB', 'TFC'])
    expect(a[0]).toMatchObject({ protein: null, sites: null, mrna: null, input4Targets: null, seriesSource: null, tfLevelSource: 'protein' })
  })
  it('readInput4 needs Source / Target and drops duplicates', () => {
    expect(readInput4('Source,Target\nA,x\nA,x\n"B",y\n')).toEqual([{ tf: 'A', mrna: 'x' }, { tf: 'B', mrna: 'y' }])
    expect(() => readInput4('a,b\n1,2\n')).toThrow(/Source/)
  })
})
