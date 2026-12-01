/**
 * Scenarios of the what-if: edits of α and β applied to the model input, and the weights of another start.
 * Adapted from kinopt-vis src/lib/resim/scenario.ts (see NOTICE).
 */
import type { ModelInput, Transform } from './engine'
import type { StartParam } from '../derive/starts'

export type Edit =
  /** Set α of (target, TF); renormalise: scale the target's other α so that Σα = 1 (TFOpt's knockout rule when the value is 0). */
  | { kind: 'alpha'; mrna: string; tf: string; value: number; renormalize: boolean }
  /** Set β of (TF, component); component null = the TF-level term; renormalise: scale the TF's other β so that Σβ = 1. */
  | { kind: 'beta'; tf: string; component: string | null; value: number; renormalize: boolean }
  /** Remove a TF from one target (mrna given) or from every target: α = 0, optionally renormalising the others. */
  | { kind: 'knockout'; tf: string; mrna: string | null; renormalize: boolean }
  /** Scale a TF's activity by f (0 ≤ f ≤ 1), as multiplying all its β: no renormalisation. */
  | { kind: 'inhibit'; tf: string; factor: number }
  | { kind: 'start'; start: number }
  | { kind: 'transform'; transform: Transform }

/** Scale the entries other than `k` so that the whole sums to 1 (no change when their sum is 0). */
function renorm(values: number[], k: number): number[] {
  const rest = values.reduce((s, v, j) => (j === k ? s : s + v), 0)
  const want = 1 - values[k]
  if (rest === 0) return values
  return values.map((v, j) => (j === k ? v : (v * want) / rest))
}

/** The weights of one start (multistart_parameters), on the structure of `input`. */
export function withStart(input: ModelInput, params: StartParam[], start: number): ModelInput {
  const a = new Map<string, number>(), b = new Map<string, number>()
  for (const p of params) {
    if (p.start !== start) continue
    if (p.parameter === 'alpha') a.set(`${p.mrna}\u0000${p.tf}`, p.value)
    else b.set(`${p.tf}\u0000${p.component ?? ''}`, p.value)
  }
  if (!a.size && !b.size) throw new Error(`start ${start} has no parameters in multistart_parameters`)
  return {
    ...input,
    edges: input.edges.map((e) => ({ ...e, alpha: a.get(`${e.mrna}\u0000${e.tf}`) ?? NaN })),
    betas: input.betas.map((x) => ({ ...x, beta: b.get(`${x.tf}\u0000${x.component ?? ''}`) ?? NaN })),
  }
}

export function applyEdits(input: ModelInput, edits: Edit[], params?: StartParam[]): ModelInput {
  let out: ModelInput = { ...input, edges: input.edges.map((e) => ({ ...e })), betas: input.betas.map((b) => ({ ...b })) }
  for (const e of edits) {
    if (e.kind === 'start') {
      if (!params) throw new Error('loading a start needs multistart_parameters')
      out = withStart(out, params, e.start)
    } else if (e.kind === 'transform') out = { ...out, transform: e.transform }
    else if (e.kind === 'alpha' || e.kind === 'knockout') {
      const targets = e.kind === 'alpha' ? [e.mrna] : e.mrna ? [e.mrna] : [...new Set(out.edges.filter((x) => x.tf === e.tf).map((x) => x.mrna))]
      for (const m of targets) {
        const idx = out.edges.map((x, i) => (x.mrna === m ? i : -1)).filter((i) => i >= 0)
        const k = idx.findIndex((i) => out.edges[i].tf === e.tf)
        if (k < 0) continue
        let vals = idx.map((i) => out.edges[i].alpha)
        vals[k] = e.kind === 'alpha' ? e.value : 0
        if (e.renormalize) vals = renorm(vals, k)
        idx.forEach((i, j) => (out.edges[i].alpha = vals[j]))
      }
    } else if (e.kind === 'beta') {
      const idx = out.betas.map((x, i) => (x.tf === e.tf ? i : -1)).filter((i) => i >= 0)
      const k = idx.findIndex((i) => out.betas[i].component === e.component)
      if (k < 0) continue
      let vals = idx.map((i) => out.betas[i].beta)
      vals[k] = e.value
      if (e.renormalize) vals = renorm(vals, k)
      idx.forEach((i, j) => (out.betas[i].beta = vals[j]))
    } else if (e.kind === 'inhibit') {
      for (const b of out.betas) if (b.tf === e.tf) b.beta *= e.factor
    }
  }
  return out
}
