/**
 * Multistart data: status per start (multistart + convergence), every start's α / β, and the two consistency checks
 * of the parameter vectors: manifest.parameter_order_sha256 against the α / β tables, and arrays/multistart_params.npy
 * against multistart_parameters. Adapted from kinopt-vis src/lib/derive/starts.ts (see NOTICE).
 */
import type { LoadedBundle } from '../model/bundle'
import type { Table } from '../model/types'
import { bool, num, str } from '../transforms/table'
import { sha256Hex } from '../io/sha256'

export interface StartRow {
  start: number
  seed: number
  objective: number | null
  success: boolean
  residual: number | null
  accepted: boolean
  selected: boolean
  /** From tables/convergence (null when the table or the value is absent). */
  rank: number | null
  nit: number | null
  feasible: boolean | null
  kktPassed: boolean | null
  kktStationarity: number | null
  kktPrimal: number | null
  kktDual: number | null
  kktComplementarity: number | null
  status: 'accepted' | 'converged, not accepted' | 'not converged'
}

const v = (x: number) => (Number.isFinite(x) ? x : null)

export async function startRows(b: LoadedBundle): Promise<StartRow[]> {
  const t = await b.table('multistart')
  const conv = b.hasTable('convergence') ? await b.table('convergence') : null
  const S = num(t, 'start'), SE = num(t, 'seed'), O = num(t, 'objective'), SU = bool(t, 'success'), R = num(t, 'residual'), A = bool(t, 'accepted'), SL = bool(t, 'selected')
  const byStart = new Map<number, number>()
  if (conv) num(conv, 'start').forEach((s, i) => byStart.set(s, i))
  const col = (name: string) => (conv && name in conv.columns ? num(conv, name) : null)
  const bcol = (name: string) => (conv && name in conv.columns ? bool(conv, name) : null)
  const RK = col('rank'), NIT = col('nit'), KS = col('kkt_stationarity'), KP = col('kkt_primal_feasibility'), KD = col('kkt_dual_feasibility'), KC = col('kkt_complementary_slackness')
  const FE = bcol('feasible'), KPASS = bcol('kkt_passed')
  return Array.from({ length: t.rows }, (_, i) => {
    const j = byStart.get(S[i])
    const at = (c: Float64Array | null) => (c && j !== undefined ? v(c[j]) : null)
    const atb = (c: (boolean | null)[] | null) => (c && j !== undefined ? c[j] : null)
    return {
      start: S[i], seed: SE[i], objective: v(O[i]), success: SU[i] === true, residual: v(R[i]), accepted: A[i] === true, selected: SL[i] === true,
      rank: at(RK), nit: at(NIT), feasible: atb(FE), kktPassed: atb(KPASS), kktStationarity: at(KS), kktPrimal: at(KP), kktDual: at(KD), kktComplementarity: at(KC),
      status: A[i] === true ? 'accepted' : SU[i] === true ? 'converged, not accepted' : 'not converged',
    }
  })
}

export interface StartParam {
  start: number
  /** Position in the parameter vector (arrays/multistart_params.npy). */
  index: number
  parameter: 'alpha' | 'beta'
  /** "α G2 ← TFA" or "β TFA S_10" / "β TFA (TF-level)" */
  label: string
  mrna: string | null
  tf: string
  component: string | null
  value: number
}

export const alphaLabel = (mrna: string, tf: string) => `α ${mrna} ← ${tf}`
export const betaLabel = (tf: string, component: string | null) => `β ${tf} ${component ?? '(TF-level)'}`

export async function startParams(b: LoadedBundle): Promise<StartParam[]> {
  const t = await b.table('multistart_parameters')
  const S = num(t, 'start'), I = num(t, 'index'), P = str(t, 'parameter'), M = str(t, 'mrna'), T = str(t, 'tf'), C = str(t, 'component'), V = num(t, 'value')
  return Array.from({ length: t.rows }, (_, i) => ({
    start: S[i], index: I[i], parameter: P[i] as 'alpha' | 'beta', mrna: M[i], tf: T[i]!, component: C[i], value: V[i],
    label: P[i] === 'alpha' ? alphaLabel(M[i]!, T[i]!) : betaLabel(T[i]!, C[i]),
  }))
}

/** Target mRNAs in Observed order (first appearance in tables/observed), as TFOpt orders the α slots. */
export function observedOrder(obs: Table): string[] {
  return [...new Set(str(obs, 'mrna').filter((x): x is string => !!x))]
}

/**
 * TFOpt's parameter labels (bundle/build.py `_parameter_labels`): per target mRNA in Observed order one α slot per
 * TF, padded to the widest mRNA ("alpha <mRNA> <TF>" or "alpha <mRNA> padding"), then per TF its β rows in
 * regulator_weights order ("beta <TF> TF" for the TF-level term, "beta <TF> <site>").
 */
export function parameterLabels(obs: Table, ew: Table, rw: Table): string[] {
  const genes = observedOrder(obs)
  const EM = str(ew, 'mrna'), ET = str(ew, 'tf')
  const byGene = new Map<string, string[]>(genes.map((g) => [g, []]))
  for (let i = 0; i < ew.rows; i++) byGene.get(EM[i]!)?.push(ET[i]!)
  const nReg = Math.max(0, ...[...byGene.values()].map((x) => x.length))
  const labels: string[] = []
  for (const g of genes) {
    const tfs = byGene.get(g)!
    for (let j = 0; j < nReg; j++) labels.push(`alpha ${g} ${j < tfs.length ? tfs[j] : 'padding'}`)
  }
  const RT = str(rw, 'tf'), RC = str(rw, 'component')
  for (let i = 0; i < rw.rows; i++) labels.push(`beta ${RT[i]} ${RC[i] ?? 'TF'}`)
  return labels
}

/** manifest.parameter_order_sha256 = sha256 of the parameter labels joined with "\n". */
export async function checkParameterOrder(b: LoadedBundle): Promise<{ ok: boolean; expected: string; actual: string; labels: string[] }> {
  const [obs, ew, rw] = await Promise.all([b.table('observed'), b.table('edge_weights'), b.table('regulator_weights')])
  const labels = parameterLabels(obs, ew, rw)
  const bytes = new TextEncoder().encode(labels.join('\n'))
  const actual = await sha256Hex(bytes.buffer as ArrayBuffer)
  return { ok: actual === b.meta.parameterOrderSha256, expected: b.meta.parameterOrderSha256, actual, labels }
}

/**
 * arrays/multistart_params.npy is the wide form of multistart_parameters: shape (starts, parameters), rows in start
 * order. Every listed (start, index) must hold the same value (padding α slots are not listed). Returns null when
 * either is absent.
 */
export async function checkStartArray(b: LoadedBundle): Promise<{ ok: boolean; message: string | null } | null> {
  if (!b.arrayEntry('multistart_params') || !b.hasTable('multistart_parameters')) return null
  const [arr, params, ms] = await Promise.all([b.array('multistart_params'), startParams(b), b.table('multistart')])
  const [nStarts, nParams] = arr.shape
  const starts = [...num(ms, 'start')].sort((x, y) => x - y)
  if (arr.shape.length !== 2 || nStarts !== starts.length)
    return { ok: false, message: `arrays/multistart_params.npy has shape (${arr.shape.join(', ')}); the bundle has ${starts.length} starts` }
  const row = new Map(starts.map((s, i) => [s, i]))
  const data = arr.data as Float64Array
  let bad = 0
  let first = ''
  for (const p of params) {
    const r = row.get(p.start)
    const x = r === undefined || p.index >= nParams ? NaN : data[r * nParams + p.index]
    if (!(x === p.value)) {
      if (!bad) first = `start ${p.start}, ${p.label}: ${x} in the array, ${p.value} in the table`
      bad++
    }
  }
  return bad ? { ok: false, message: `arrays/multistart_params.npy differs from multistart_parameters in ${bad} value(s) (first: ${first})` } : { ok: true, message: null }
}
