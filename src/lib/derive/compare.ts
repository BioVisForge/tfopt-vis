/**
 * Run comparison A vs B for TFOpt bundles. Alignment rules from kinopt-vis (transforms/compare.ts): parameters are
 * paired by position when both bundles have the same parameter_order_sha256 (names checked), otherwise by name, and
 * rows present in only one run are listed, never dropped. Adapted from kinopt-vis src/lib/derive/compare.ts (see NOTICE).
 */
import type { LoadedBundle } from '../model/bundle'
import { Names } from '../model/names'
import { alignParameters, type Alignment, type ParamDelta } from '../transforms/compare'
import { bool, num, str } from '../transforms/table'
import { hasPenalty, recordedLoss } from '../resim/penalty'
import { restrictions, shownSetting } from './provenance'
import { loadTargetPoints } from './targets'
import { alphaLabel, betaLabel } from './starts'

export interface RunInfo {
  label: string
  bundleId: string
  tfopt: string
  loss: string
  commit: string | null
  transform: string | null
  method: string
  nStarts: string
  config: string
  verified: boolean
  selectedStart: number | null
  /** Licence limits of the run's network. */
  restrictions: string[]
}

export interface PairRow {
  key: string
  a: number | null
  b: number | null
  delta: number | null
}

export interface Comparison {
  a: RunInfo
  b: RunInfo
  sameConfig: boolean
  /** Differences that make parts of the comparison misleading. */
  warnings: string[]
  configDiff: { key: string; a: string; b: string }[]
  params: Alignment<ParamDelta>
  fit: (PairRow & { target: string; time: number; observed: number | null })[]
  metrics: (PairRow & { metric: string })[]
  knockouts: (PairRow & { target: string; tf: string })[]
  objectives: { run: 'A' | 'B'; start: number; objective: number; accepted: boolean; selected: boolean }[]
  checks: { check: string; a: string; b: string }[]
  targetsOnlyA: string[]
  targetsOnlyB: string[]
  /** Labels for text about both runs. */
  names: Names
}

const info = (b: LoadedBundle): RunInfo => ({
  label: b.label,
  bundleId: b.meta.bundleId,
  tfopt: b.meta.tfoptVersion,
  loss: String(b.meta.config.loss_type ?? '—'),
  commit: b.meta.gitCommit,
  transform: b.meta.modelVariant,
  method: String(b.meta.config.method ?? '—'),
  nStarts: String(b.meta.config.n_starts ?? '—'),
  config: b.meta.configSha256,
  verified: b.verified,
  selectedStart: b.meta.selectedStart,
  restrictions: restrictions(b.meta),
})
const v = (x: number) => (Number.isFinite(x) ? x : null)
const d = (a: number | null, b: number | null) => (a !== null && b !== null ? b - a : null)

async function paramValues(b: LoadedBundle) {
  const [ew, rw] = await Promise.all([b.table('edge_weights'), b.table('regulator_weights')])
  return [
    ...Array.from({ length: ew.rows }, (_, i) => ({ name: alphaLabel(str(ew, 'mrna')[i]!, str(ew, 'tf')[i]!), value: num(ew, 'alpha')[i], group: 'alpha' })),
    ...Array.from({ length: rw.rows }, (_, i) => ({ name: betaLabel(str(rw, 'tf')[i]!, str(rw, 'component')[i]), value: num(rw, 'beta')[i], group: 'beta' })),
  ]
}

function pair<T>(a: Map<string, T>, b: Map<string, T>, val: (t: T) => number | null) {
  const keys = [...new Set([...a.keys(), ...b.keys()])]
  return keys.map((k) => {
    const x = a.has(k) ? val(a.get(k)!) : null
    const y = b.has(k) ? val(b.get(k)!) : null
    return { key: k, a: x, b: y, delta: d(x, y) }
  })
}

async function passCount(b: LoadedBundle, table: string): Promise<string> {
  if (!b.hasTable(table)) return 'absent'
  const t = await b.table(table)
  const p = bool(t, 'passed')
  return `${p.filter((x) => x === true).length}/${t.rows}`
}

/** Loss version as recorded, 1 before TFOpt 0.3.0; null when the record is missing. */
async function lossVersion(b: LoadedBundle): Promise<unknown> {
  const r = await recordedLoss(b)
  return r ? (r.version ?? 1) : b.contract === '1.0' ? 1 : null
}

/**
 * Inputs whose files differ. Runs of one schema version are compared by the files the model read; otherwise by the files
 * as given, because TFOpt 0.3.0 rewrites its inputs. An input that one bundle does not name counts as different.
 */
export function differentInputs(A: LoadedBundle, B: LoadedBundle): string[] {
  const same = A.names.empty === B.names.empty
  const hashes = (b: LoadedBundle) => new Map((same || !b.meta.sourceInputs.length ? b.meta.inputs : b.meta.sourceInputs).map((i) => [i.name, i.sha256]))
  const a = hashes(A), b = hashes(B)
  // the network has its own warning when both bundles describe it
  return ['input1', 'input3', ...(same && !(A.meta.network && B.meta.network) ? ['input4'] : [])].filter((n) => a.get(n) !== b.get(n))
}

export async function comparisonWarnings(A: LoadedBundle, B: LoadedBundle): Promise<string[]> {
  const out: string[] = []
  if (hasPenalty(Number(A.meta.config.loss_type)) && hasPenalty(Number(B.meta.config.loss_type))) {
    const [a, b] = await Promise.all([lossVersion(A), lossVersion(B)])
    if (a !== b) out.push(`The objectives are not comparable: loss version ${a ?? 'not recorded'} in A, ${b ?? 'not recorded'} in B. TFOpt 0.3.0 (loss version 2) scales the β penalty of losses 5 and 6 by the variance of the observed series; earlier versions do not.`)
  }
  if (A.names.empty !== B.names.empty) out.push(`${A.names.empty ? 'B' : 'A'} names proteins by canonical id (bundle schema 1.1), ${A.names.empty ? 'A' : 'B'} by the names of its input files (1.0). Weights, targets and edges are paired by these names, so the same protein can appear as unpaired in both.`)
  const files = differentInputs(A, B)
  if (files.length) out.push(`The runs read different input files: ${files.join(', ')} (sha256 differs). A difference in fit or weights can come from the data.`)
  const na = A.meta.network, nb = B.meta.network
  if (na && nb && na.edgesSha256 !== nb.edgesSha256) out.push(`The runs were fitted on different networks (edges_sha256 differs)${na.inputSha256 === nb.inputSha256 ? ', although both networks were built from the same entity list' : ''}. A difference in weights can come from the network.`)
  return out
}

export async function compareRuns(A: LoadedBundle, B: LoadedBundle): Promise<Comparison> {
  const [pa, pb, sa, sb] = await Promise.all([paramValues(A), paramValues(B), loadTargetPoints(A), loadTargetPoints(B)])
  const params = alignParameters(pa, pb, A.meta.parameterOrderSha256, B.meta.parameterOrderSha256)
  const ia = new Map(sa.map((p) => [`${p.key}@${p.time}`, p])), ib = new Map(sb.map((p) => [`${p.key}@${p.time}`, p]))
  const fit = pair(ia, ib, (p) => p.est).map((r) => {
    const p = ia.get(r.key) ?? ib.get(r.key)!
    return { ...r, target: p.key, time: p.time, observed: (ia.get(r.key) ?? ib.get(r.key))!.obs }
  })
  const metricMap = async (b: LoadedBundle) => {
    const t = await b.table('metrics')
    return new Map(str(t, 'metric').map((m, i) => [m!, v(num(t, 'value')[i])]))
  }
  const [ma, mb] = await Promise.all([metricMap(A), metricMap(B)])
  const metrics = pair(ma, mb, (x) => x).filter((r) => r.a !== null || r.b !== null).map((r) => ({ ...r, metric: r.key }))
  const koMap = async (b: LoadedBundle) => {
    if (!b.hasTable('knockout_effects')) return new Map<string, { target: string; tf: string; v: number | null }>()
    const t = await b.table('knockout_effects')
    const M = str(t, 'mrna'), T = str(t, 'tf'), D = num(t, 'delta_auc')
    return new Map(Array.from({ length: t.rows }, (_, i) => [`${M[i]}|${T[i]}`, { target: M[i]!, tf: T[i]!, v: v(D[i]) }]))
  }
  const [ka, kb] = await Promise.all([koMap(A), koMap(B)])
  const knockouts = pair(ka, kb, (x) => x.v).map((r) => ({ ...r, target: (ka.get(r.key) ?? kb.get(r.key))!.target, tf: (ka.get(r.key) ?? kb.get(r.key))!.tf }))
  const obj = async (b: LoadedBundle, run: 'A' | 'B') => {
    const t = await b.table('multistart')
    return Array.from({ length: t.rows }, (_, i) => ({ run, start: num(t, 'start')[i], objective: num(t, 'objective')[i], accepted: bool(t, 'accepted')[i] === true, selected: bool(t, 'selected')[i] === true })).filter((r) => Number.isFinite(r.objective))
  }
  const objectives = [...(await obj(A, 'A')), ...(await obj(B, 'B'))]
  const checks = [
    { check: 'constraint checks passed', a: await passCount(A, 'constraint_checks'), b: await passCount(B, 'constraint_checks') },
    { check: 'KKT conditions passed', a: await passCount(A, 'kkt_conditions'), b: await passCount(B, 'kkt_conditions') },
    { check: 'targets with a negative prediction', a: A.hasTable('prediction_check') ? String(bool(await A.table('prediction_check'), 'negative').filter(Boolean).length) : 'absent', b: B.hasTable('prediction_check') ? String(bool(await B.table('prediction_check'), 'negative').filter(Boolean).length) : 'absent' },
    { check: 'targets reproduced', a: A.hasTable('reconstruction') ? `${bool(await A.table('reconstruction'), 'reproduced').filter(Boolean).length}/${(await A.table('reconstruction')).rows}` : 'absent', b: B.hasTable('reconstruction') ? `${bool(await B.table('reconstruction'), 'reproduced').filter(Boolean).length}/${(await B.table('reconstruction')).rows}` : 'absent' },
  ]
  const ca = A.meta.config, cb = B.meta.config
  const configDiff = [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort().map((k) => ({ key: k, a: JSON.stringify(shownSetting(ca[k])) ?? '—', b: JSON.stringify(shownSetting(cb[k])) ?? '—' })).filter((x) => x.a !== x.b)
  const tA = new Set(sa.map((p) => p.key)), tB = new Set(sb.map((p) => p.key))
  return {
    a: info(A),
    b: info(B),
    sameConfig: A.meta.configSha256 === B.meta.configSha256,
    warnings: await comparisonWarnings(A, B),
    configDiff,
    params,
    fit,
    metrics,
    knockouts,
    objectives,
    checks,
    targetsOnlyA: [...tA].filter((s) => !tB.has(s)),
    targetsOnlyB: [...tB].filter((s) => !tA.has(s)),
    names: Names.merge(A.names, B.names),
  }
}
