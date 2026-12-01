import { describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { runWhatIf, encodeScenario, decodeScenario } from '../../src/lib/resim/whatif'
import { compareRuns } from '../../src/lib/derive/compare'
import { startParams } from '../../src/lib/derive/starts'
import { rows } from '../../src/lib/transforms/table'
import type { Edit } from '../../src/lib/resim/scenario'
import { zipSource } from './helpers'

describe('what-if', () => {
  it('no edits: the scenario equals the baseline, fit and objective equal the workbook', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic-l2'))
    const r = await loadResim(b)
    const w = runWhatIf(r, [])
    expect(w.violations).toEqual([])
    expect(w.targets.every((t) => t.deltaAuc === 0)).toBe(true)
    const met = rows(await b.table('metrics'))
    const sse = met.find((m) => m.metric === 'SSE')!.value as number
    expect(Math.abs(w.fit!.baseline.sse - sse)).toBeLessThan(1e-12)
    const selected = rows(await b.table('multistart')).find((m) => m.selected)!
    expect(Math.abs(w.fit!.baseline.objective.total - (selected.objective as number))).toBeLessThan(1e-12)
    expect(w.fit!.baseline.objective.regularization).toBeGreaterThan(0)
  })
  it("knocking one TF out of one target (no renormalisation) is TFOpt's knockout_effects row", async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const r = await loadResim(b)
    const ko = rows(await b.table('knockout_effects'))
    for (const k of ko) {
      const w = runWhatIf(r, [{ kind: 'knockout', tf: String(k.tf), mrna: String(k.mrna), renormalize: false }])
      const t = w.targets.find((x) => x.mrna === k.mrna)!
      expect(Math.abs(t.deltaAuc - (k.delta_auc as number)), `${k.mrna} ${k.tf}`).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(k.delta_auc as number)))
      expect(Math.abs(t.deltaPeak - (k.delta_peak as number))).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(k.delta_peak as number)))
    }
  })
  it('flags constraint violations and loads another start', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const r = await loadResim(b)
    const w = runWhatIf(r, [{ kind: 'alpha', mrna: 'G2', tf: 'TFA', value: 1.2, renormalize: false }])
    expect(w.violations.join()).toMatch(/α G2 ← TFA = 1\.200 outside \[0, 1\]/)
    expect(w.violations.join()).toMatch(/Σα of G2/)
    const params = await startParams(b)
    const other = runWhatIf(r, [{ kind: 'start', start: 0 }], params)
    expect(other.fit).not.toBeNull()
  })
  it('scenario round-trips through the URL', () => {
    const e: Edit[] = [{ kind: 'beta', tf: 'TFA', component: null, value: 0.3, renormalize: true }, { kind: 'transform', transform: 'none' }]
    expect(decodeScenario(encodeScenario(e))).toEqual(e)
    expect(decodeScenario('!!')).toBeNull()
  })
})

describe('run comparison', () => {
  it('clip vs none: weights paired by position, transform and fits differ, knockouts paired by edge', async () => {
    const [a, b] = await Promise.all([LoadedBundle.open(zipSource('synthetic')), LoadedBundle.open(zipSource('synthetic-none'))])
    const c = await compareRuns(a, b)
    expect(c.params.mode).toBe('aligned')
    expect(c.params.pairs).toHaveLength(14)
    expect(c.configDiff.map((d) => d.key)).toContain('prediction_transform')
    expect(c.knockouts).toHaveLength(7)
    expect(c.knockouts[0]).toMatchObject({ target: 'G1', tf: 'TFA' })
    expect(c.fit).toHaveLength(36)
    expect(c.targetsOnlyA).toEqual([])
    expect(c.checks.find((x) => x.check === 'targets reproduced')).toMatchObject({ a: '4/4', b: '4/4' })
  })
})
