import { describe, expect, it } from 'vitest'
import { Names, NO_NAMES } from '../../src/lib/model/names'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { nameFormats, nameOptions } from '../../src/lib/plot/context'
import { compareRuns } from '../../src/lib/derive/compare'
import { deltasCsv } from '../../src/lib/compare/report'
import { zipSource } from './helpers'

const n = new Names(new Map([['P1', 'EGFR'], ['P2', 'SHC1'], ['P3', 'SHC1'], ['P4', null], ['P5', 'P1x'], ['P6', 'P4']]))

describe('gene names', () => {
  it('symbol; the id when there is none; both when the symbol is shared or is another id', () => {
    expect(['P1', 'P2', 'P3', 'P4', 'P6', 'other'].map((x) => n.label(x))).toEqual(['EGFR', 'SHC1 (P2)', 'SHC1 (P3)', 'P4', 'P4 (P6)', 'other'])
    expect([n.full('P1'), n.full('P4')]).toEqual(['EGFR (P1)', 'P4'])
  })
  it('replaces whole ids in text once, never inside a site id', () => {
    expect(n.text('α P1 ← P2, P1.')).toBe('α EGFR ← SHC1 (P2), EGFR.')
    expect(n.text('P1-S-10-phospho xP1 P11')).toBe('P1-S-10-phospho xP1 P11')
    expect(n.text('P6 P4')).toBe('P4 (P6) P4')
  })
  it('adds a gene column beside id columns only', () => {
    expect(n.rows([{ tf: 'P1', v: 1, what: 'a' }, { tf: null, v: 2, what: 'P1' }])).toEqual([{ tf: 'P1', tf_gene: 'EGFR', v: 1, what: 'a' }, { tf: null, tf_gene: null, v: 2, what: 'P1' }])
    expect(n.rows([{ tf: 'P1', tf_gene: 'x' }])).toEqual([{ tf: 'P1', tf_gene: 'x' }])
    const rows = [{ tf: 'P1' }]
    expect(NO_NAMES.rows(rows)).toBe(rows)
    expect(NO_NAMES.text('P1')).toBe('P1')
  })
  it('two runs: ids are shown too when only one run has symbols', () => {
    expect(Names.merge(n, NO_NAMES).label('P1')).toBe('EGFR (P1)')
    expect(Names.merge(n, n).label('P1')).toBe('EGFR')
    expect(Names.merge(NO_NAMES, NO_NAMES).empty).toBe(true)
  })
  it('plot options: ticks, titles and labels are renamed, domains keep the ids', () => {
    const o = nameOptions({ title: 'of P1', y: { type: 'band', domain: ['P1', 'P2'], tickFormat: (d: string) => `▶ ${d}` }, x: { type: 'band', domain: [1, 2] } }, n)
    expect(o.title).toBe('of EGFR')
    expect(o.y.domain).toEqual(['P1', 'P2'])
    expect(o.y.tickFormat('P1')).toBe('▶ EGFR')
    expect(nameFormats.has(o.y.tickFormat)).toBe(true)
    expect(o.x.tickFormat).toBeUndefined()
    const same = { title: 'P1' }
    expect(nameOptions(same, NO_NAMES)).toBe(same)
  })
})

describe('names of a bundle', () => {
  it('schema 1.0: none', async () => {
    expect((await LoadedBundle.open(zipSource('synthetic'))).names.empty).toBe(true)
  })
  it('schema 1.1: proteins, not sites; shared and missing symbols', async () => {
    const { names } = await LoadedBundle.open(zipSource('v1.1/synthetic-l6'))
    expect(['Z9ZZT1', 'Z9ZZG1', 'Z9ZZG2', 'Z9ZZG3', 'Z9ZZG4'].map((x) => names.label(x))).toEqual(['TFA', 'G1', 'Z9ZZG2', 'G3 (Z9ZZG3)', 'G3 (Z9ZZG4)'])
    expect(names.label('Z9ZZT1-S-10-phospho')).toBe('Z9ZZT1-S-10-phospho')
  })
  it('the comparison CSV keeps the ids and adds a label column', async () => {
    const [a, b] = await Promise.all([LoadedBundle.open(zipSource('v1.1/synthetic')), LoadedBundle.open(zipSource('v1.1/synthetic-l5'))])
    const csv = deltasCsv(await compareRuns(a, b))
    expect(csv).toContain('kind,key,key_label,time')
    expect(csv).toContain('α Z9ZZG1 ← Z9ZZT1,α G1 ← TFA')
  })
})
