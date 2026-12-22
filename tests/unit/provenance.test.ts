import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { csvMarks, restrictions, shownSetting } from '../../src/lib/derive/provenance'
import { provenanceText } from '../../src/lib/export/settings'
import { csvWithHeader, withMetadata } from '../../src/lib/export/formats'
import { compareRuns, comparisonWarnings } from '../../src/lib/derive/compare'
import { deltasCsv } from '../../src/lib/compare/report'
import { provenanceInputs } from '../../src/lib/derive/inputs-coverage'
import { zipSource } from './helpers'

const open = (n: string) => LoadedBundle.open(zipSource(n))

describe('provenance of schema 1.1', () => {
  it('licence limits are repeated in exports, and absent without any', async () => {
    const r = restrictions((await open('v1.1/synthetic-reference')).meta)
    expect(r).toEqual(['non-commercial use only', 'no redistribution'])
    for (const n of ['v1.1/synthetic', 'synthetic']) expect(restrictions((await open(n)).meta)).toEqual([])
    const p = { bundleIds: ['x'], commits: ['TFOpt'], panelId: 'p', viewerVersion: '0', exportDate: 'd' }
    expect(provenanceText({ ...p, restrictions: r })).toMatch(/Network licence: non-commercial use only, no redistribution$/)
    expect(provenanceText({ ...p, restrictions: [] })).not.toMatch(/licence/)
    expect(csvWithHeader({ title: 't', caption: 'c' } as any, { ...p, restrictions: r }, [])).toContain('# Network licence: non-commercial')
    expect(csvMarks(await open('v1.1/synthetic-reference'))).toBe('# Network licence: non-commercial use only, no redistribution\n')
    expect(csvMarks(await open('synthetic'))).toBe('')
    expect(withMetadata('<svg><defs></defs></svg>', { ...p, commits: ['a<b$&'], restrictions: r })).toMatch(/^<svg><metadata>.*a&lt;b\$&amp;.*no redistribution<\/metadata><defs>/)
  })
  it('shows absolute paths without their folders', () => {
    expect(['/srv/run/study', '~/a/b.csv', 'C:\\x\\y', '\\\\host\\share\\z'].map(shownSetting)).toEqual(['…/study', '…/b.csv', '…/y', '…/z'])
    expect(['data/network', 'clip', 3, null, '/'].map(shownSetting)).toEqual(['data/network', 'clip', 3, null, '/'])
  })
  it('a network by reference is not a missing file', async () => {
    const p = await provenanceInputs(await open('v1.1/synthetic-reference'))
    expect([p.input4, p.byReference]).toEqual([null, true])
    expect(p.notes.join()).toMatch(/input4\.csv .* on purpose/)
    expect((await provenanceInputs(await open('v1.1/synthetic'))).byReference).toBe(false)
  })
})

describe('comparison warnings', () => {
  it('loss 5 / 6 of different loss versions; id schemes; none for equal runs', async () => {
    const [old, l5, l6, l0, old0] = await Promise.all(['synthetic-l2', 'v1.1/synthetic-l5', 'v1.1/synthetic-l6', 'v1.1/synthetic', 'synthetic'].map(open))
    const w = await comparisonWarnings(old, l5)
    expect(w[0]).toMatch(/loss version 1 in A, 2 in B/)
    expect(w[1]).toMatch(/^B names proteins by canonical id/)
    expect((await comparisonWarnings(l5, l6)).join()).not.toMatch(/loss version/)
    expect((await comparisonWarnings(old0, l0)).join()).not.toMatch(/loss version/)
    // l6 has one more input3 row, which TFOpt could not map: the files the model read are equal
    expect((await comparisonWarnings(l5, l6)).join()).not.toMatch(/input files/)
    expect(await comparisonWarnings(l0, l5)).toEqual([])
    expect(await comparisonWarnings(old, old0)).toEqual([])
  })
  it('different networks, in the downloads too', async () => {
    const [a, b] = await Promise.all([open('v1.1/synthetic'), open('v1.1/synthetic')])
    b.meta.network = { ...b.meta.network!, edgesSha256: 'f'.repeat(64), noRedistribution: true }
    const c = await compareRuns(a, b)
    expect(c.warnings.join()).toMatch(/different networks .* same entity list/)
    const csv = deltasCsv(c)
    expect(csv).toMatch(/# WARNING: The runs were fitted on different networks/)
    expect(csv).toContain('# B: Network licence: no redistribution')
  })
  it('input files that differ under the same name, in both schemas', async () => {
    for (const n of ['synthetic', 'v1.1/synthetic']) {
      const [a, b] = await Promise.all([open(n), open(n)])
      a.meta.config.input1 = '/x/control/input1.csv'
      b.meta.config.input1 = '/x/treated/input1.csv'
      expect(await comparisonWarnings(a, b)).toEqual([])
      b.meta.inputs = b.meta.inputs.map((i) => (i.name === 'input1' ? { ...i, sha256: '0'.repeat(64) } : i))
      expect((await comparisonWarnings(a, b)).join()).toMatch(/different input files: input1 \(sha256 differs\)/)
    }
  })
  it('settings that differ only in their folders are not differences', async () => {
    const [a, b] = await Promise.all([open('v1.1/synthetic-study'), open('v1.1/synthetic-study')])
    a.meta.config.study = '/one/s'
    b.meta.config.study = '/two/s'
    expect((await compareRuns(a, b)).configDiff).toEqual([])
    b.meta.config.study = '/two/other'
    expect((await compareRuns(a, b)).configDiff).toEqual([{ key: 'study', a: '"…/s"', b: '"…/other"' }])
  })
})
