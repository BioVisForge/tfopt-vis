/**
 * Parity of the in-browser TFOpt model (src/lib/resim) with TFOpt itself: with unchanged weights, the engine
 * reproduces the tables TFOpt wrote into each fixture bundle (0.2.0: schema 1.0; 0.3.0: v1.1/) (docs/design/MAPPING.md §4.2). Every numeric column
 * at |Δ| ≤ 1e-12 · max(1, |x|); strings, booleans, counts, order and nulls exactly. The largest error per table is
 * printed at the end. Adapted from kinopt-vis tests/parity/engine.test.ts (see NOTICE).
 */
import { afterAll, describe, expect, it } from 'vitest'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { loadResim } from '../../src/lib/resim/load'
import { Model, curveSimilarity, fitMetrics, fitQuality, network, objective } from '../../src/lib/resim/engine'
import { withStart } from '../../src/lib/resim/scenario'
import { startParams } from '../../src/lib/derive/starts'
import { rows } from '../../src/lib/transforms/table'
import { zipSource } from '../unit/helpers'

const TOL = 1e-12
const worst: Record<string, number> = {}

function same(what: string, x: unknown, y: unknown) {
  const isNum = (v: unknown) => typeof v === 'number' || typeof v === 'bigint'
  const nul = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  if (nul(x) || nul(y)) {
    expect(nul(x) && nul(y), `${what}: ${x} vs ${y} (null must match null)`).toBe(true)
    return
  }
  if (isNum(x) && isNum(y)) {
    const a = Number(x), b = Number(y)
    const err = Math.abs(a - b) / Math.max(1, Math.abs(b))
    const key = what.split(' ')[0]
    worst[key] = Math.max(worst[key] ?? 0, err)
    expect(err, `${what}: ${a} vs ${b}`).toBeLessThanOrEqual(TOL)
    return
  }
  expect(x, what).toEqual(y)
}

/** Compare engine rows with a bundle table: same rows in the same order, every column the bundle has. */
async function compareTable(b: LoadedBundle, table: string, got: Record<string, unknown>[], skip: string[] = []) {
  const want = rows(await b.table(table))
  expect(got.length, `${table} rows`).toBe(want.length)
  want.forEach((w, i) => {
    for (const [col, y] of Object.entries(w)) if (!skip.includes(col)) same(`${table} [${i}].${col}`, got[i][col], y)
  })
}

const FIXTURES = ['synthetic', 'synthetic-none', 'synthetic-softplus', 'synthetic-l2', 'v1.1/synthetic', 'v1.1/synthetic-l5', 'v1.1/synthetic-l6', 'v1.1/synthetic-study']

describe.each(FIXTURES)('engine reproduces the bundle tables of %s', (fx) => {
  const open = async () => {
    const b = await LoadedBundle.open(zipSource(fx))
    return { b, r: await loadResim(b) }
  }
  it('tf_activity, contributions, estimated, prediction_check', async () => {
    const { b, r } = await open()
    expect(r.notes).toEqual([])
    const m = r.model
    await compareTable(b, 'tf_activity', m.tfActivity())
    await compareTable(b, 'contributions', m.contributions())
    await compareTable(b, 'estimated', m.estimated())
    await compareTable(b, 'prediction_check', m.predictionCheck())
  })
  it('regulatory_effect_summary, protein_phosphosite_components, beta_bound_pressure, alpha_summary', async () => {
    const { b, r } = await open()
    const m = r.model
    await compareTable(b, 'regulatory_effect_summary', m.effectSummary())
    // site_id (schema 1.1) is an identifier the engine does not compute
    await compareTable(b, 'protein_phosphosite_components', m.components((tf, c) => r.sources.get(`${tf}\u0000${c ?? ''}`) ?? null), ['site_id'])
    await compareTable(b, 'beta_bound_pressure', m.betaBoundPressure(r.bounds.lower, r.bounds.upper), ['site_id'])
    await compareTable(b, 'alpha_summary', m.alphaSummary())
  })
  it('edge_contributions, knockout_effects, target_dominant_regulators, regulatory_load', async () => {
    const { b, r } = await open()
    const m = r.model
    const edges = m.edgeContributions()
    await compareTable(b, 'edge_contributions', edges as unknown as Record<string, unknown>[])
    await compareTable(b, 'knockout_effects', m.knockouts().map((k) => ({ ...k, analysis: 'fixed-parameter removal; no refitting' })))
    await compareTable(b, 'target_dominant_regulators', m.dominance(r.estimated))
    await compareTable(b, 'regulatory_load', m.regulatoryLoad(edges, r.bounds))
  })
  it('fit_quality, curve_similarity, network_edges, network_nodes', async () => {
    const { b, r } = await open()
    const m = r.model
    const targets = r.input.targets
    await compareTable(b, 'fit_quality', fitQuality(m.time, r.observed, r.estimated, targets))
    // TFOpt sorts curve_similarity by rank (stable for ties, NaN last)
    const cs = curveSimilarity(m.time, r.observed, r.estimated, targets)
      .map((x, i) => ({ x, i }))
      .sort((p, q) => (Number.isNaN(p.x.frechet_rank) ? 1 : 0) - (Number.isNaN(q.x.frechet_rank) ? 1 : 0) || p.x.frechet_rank - q.x.frechet_rank || p.i - q.i)
      .map((p) => p.x)
    await compareTable(b, 'curve_similarity', cs)
    const net = network(m.edgeContributions(), m.knockouts())
    await compareTable(b, 'network_edges', net.edges)
    await compareTable(b, 'network_nodes', net.nodes)
  })
  it('the objective of every start (multistart.objective) and the workbook metrics', async () => {
    const { b, r } = await open()
    const params = await startParams(b)
    const ms = rows(await b.table('multistart'))
    const targets = r.input.targets
    const flat = (mp: Map<string, Float64Array>, ts: string[]) => Float64Array.from(ts.flatMap((t) => Array.from(mp.get(t)!)))
    const obs = flat(r.observed, targets)
    for (const row of ms) {
      const m = new Model(withStart(r.input, params, Number(row.start)))
      const pred = Float64Array.from(m.targets.flatMap((t) => Array.from(t.prediction)))
      const o = objective(obs, pred, m.input.betas.map((x) => x.beta), r.lossType, r.penalty.scale)
      same(`objective start ${row.start}`, o.total, row.objective)
    }
    const met = rows(await b.table('metrics'))
    const value = (name: string) => met.find((x) => x.metric === name)?.value
    const fm = fitMetrics(obs, flat(r.estimated, targets))
    for (const [k, name] of [['SSE', 'SSE'], ['MSE', 'MSE'], ['RMSE', 'RMSE'], ['MAE', 'MAE'], ['MAPE', 'MAPE'], ['R2', 'R^2']] as const)
      same(`metrics ${name}`, fm[k], value(name))
  })
})

afterAll(() => {
  console.log('largest relative error per table:', Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, v.toExponential(2)])))
})

describe.each(FIXTURES)('time alignment of %s: input1 (MS grid) at the RNA times reproduces resim/tf_series', (fx) => {
  it('copied values exactly, PCHIP values within 1e-12; input3 mRNA fallbacks unchanged', async () => {
    const { alignToRna, readInput1, readInput3 } = await import('../../src/lib/resim/align')
    const b = await LoadedBundle.open(zipSource(fx))
    const ms = (b.meta.config.ms_time_points as number[]).map(Number)
    const rna = (b.meta.config.time_points as number[]).map(Number)
    const in1 = readInput1(await b.text('provenance/inputs/input1.csv'))
    const in3 = readInput3(await b.text('provenance/inputs/input3.csv'))
    const ts = rows(await b.table('tf_series'))
    let interpolated = 0
    for (const r of ts) {
      if (r.source === null) continue
      const k = rna.indexOf(Number(r.time))
      let got: number
      if (r.source === 'input3 mRNA fallback') got = in3.get(String(r.tf))![k]
      else {
        const row = in1.find((x) => x.gene === r.tf && x.psite === (r.component ?? ''))!
        const a = alignToRna(row.ms, ms, rna, b.meta.config.ms_alignment as 'by_time')
        if (a.interpolated[k]) interpolated++
        got = a.values[k]
      }
      same(`tf_series ${r.tf} ${r.component} ${r.time}`, got, r.value)
    }
    // RNA 15 min is not on the MS grid (16 min is): PCHIP is exercised
    expect(interpolated).toBeGreaterThan(0)
  })
})
