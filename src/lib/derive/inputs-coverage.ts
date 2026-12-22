/**
 * Inputs & coverage: the regulatory graph's degrees, the input4 edges TFOpt left out, and which data exist per TF
 * (input1 protein row, input1 sites, input3 mRNA) against what the model used (regulator_weights.source,
 * resim/tf_series.source). Provenance inputs are optional: without them only what the tables say is known (null).
 */
import type { LoadedBundle } from '../model/bundle'
import type { Table } from '../model/types'
import { str } from '../transforms/table'
import { parseCsv, readInput1, readInput3, type Input1Row } from '../resim/align'

export interface Edge {
  tf: string
  mrna: string
}

/** TFs per target (edge_weights order of first appearance) and targets per TF (most first, then by name). */
export function degrees(ew: Table): { perTarget: { mrna: string; tfs: number }[]; perTf: { tf: string; targets: number }[] } {
  const M = str(ew, 'mrna'), T = str(ew, 'tf')
  const byTarget = new Map<string, Set<string>>(), byTf = new Map<string, Set<string>>()
  for (let i = 0; i < ew.rows; i++) {
    ;(byTarget.get(M[i]!) ?? byTarget.set(M[i]!, new Set()).get(M[i]!)!).add(T[i]!)
    ;(byTf.get(T[i]!) ?? byTf.set(T[i]!, new Set()).get(T[i]!)!).add(M[i]!)
  }
  return {
    perTarget: [...byTarget].map(([mrna, s]) => ({ mrna, tfs: s.size })),
    perTf: [...byTf].map(([tf, s]) => ({ tf, targets: s.size })).sort((a, b) => b.targets - a.targets || (a.tf < b.tf ? -1 : 1)),
  }
}

/** input4.csv (Source = TF, Target = target mRNA), in file order, duplicates removed. */
export function readInput4(text: string): Edge[] {
  const [head, ...rows] = parseCsv(text)
  const si = head.findIndex((h) => h.trim() === 'Source'), ti = head.findIndex((h) => h.trim() === 'Target')
  if (si < 0 || ti < 0) throw new Error('input4.csv has no Source / Target columns')
  const seen = new Set<string>()
  const out: Edge[] = []
  for (const r of rows) {
    const tf = (r[si] ?? '').trim(), mrna = (r[ti] ?? '').trim()
    const k = `${tf}\u0000${mrna}`
    if (!tf || !mrna || seen.has(k)) continue
    seen.add(k)
    out.push({ tf, mrna })
  }
  return out
}

/** The input4 edges that are not in edge_weights (TFOpt drops a TF without any input1 / input3 series). */
export function excludedEdges(input4: Edge[], ew: Table): Edge[] {
  const M = str(ew, 'mrna'), T = str(ew, 'tf')
  const kept = new Set(Array.from({ length: ew.rows }, (_, i) => `${T[i]}\u0000${M[i]}`))
  return input4.filter((e) => !kept.has(`${e.tf}\u0000${e.mrna}`))
}

export interface TfAvailability {
  tf: string
  /** input1 has a protein row (empty Psite) for the TF; null without input1.csv. */
  protein: boolean | null
  /** Number of input1 site rows of the TF; null without input1.csv. */
  sites: number | null
  /** input3 has an mRNA row of the TF; null without input3.csv. */
  mrna: boolean | null
  /** In the fitted model (regulator_weights). */
  inModel: boolean
  /** regulator_weights.source of the TF-level row (protein, mrna, first_site; null: no series). */
  tfLevelSource: string | null
  /** resim/tf_series.source of the TF-level row (e.g. "input1 protein", "input3 mRNA fallback"). */
  seriesSource: string | null
  /** Site components with a β in regulator_weights. */
  sitesUsed: number
  /** Number of targets of the TF in edge_weights. */
  targets: number
  /** Number of targets of the TF in input4 (null without input4.csv). */
  input4Targets: number | null
}

/**
 * Per TF: what the inputs hold and what the model used. TFs are those of regulator_weights, edge_weights and (when
 * present) input4, sorted; a TF of input4 only is one TFOpt excluded.
 */
export function tfAvailability(rw: Table, ew: Table, ts: Table | null, in1: Input1Row[] | null, in3: Map<string, Float64Array> | null, in4: Edge[] | null): TfAvailability[] {
  const RT = str(rw, 'tf'), RC = str(rw, 'component'), RS = str(rw, 'source')
  const tfLevel = new Map<string, string | null>(), sitesUsed = new Map<string, number>()
  for (let i = 0; i < rw.rows; i++) {
    if (RC[i] === null) tfLevel.set(RT[i]!, RS[i])
    else sitesUsed.set(RT[i]!, (sitesUsed.get(RT[i]!) ?? 0) + 1)
  }
  const seriesSource = new Map<string, string | null>()
  if (ts) {
    const T = str(ts, 'tf'), C = str(ts, 'component'), S = str(ts, 'source')
    for (let i = 0; i < ts.rows; i++) if (C[i] === null && !seriesSource.has(T[i]!)) seriesSource.set(T[i]!, S[i])
  }
  const targets = new Map<string, number>()
  for (const t of str(ew, 'tf')) targets.set(t!, (targets.get(t!) ?? 0) + 1)
  const in4Targets = new Map<string, number>()
  for (const e of in4 ?? []) in4Targets.set(e.tf, (in4Targets.get(e.tf) ?? 0) + 1)
  const tfs = [...new Set([...RT, ...str(ew, 'tf'), ...(in4 ?? []).map((e) => e.tf)].filter((x): x is string => !!x))].sort()
  return tfs.map((tf) => {
    const rows1 = in1?.filter((r) => r.gene === tf) ?? null
    return {
      tf,
      protein: rows1 ? rows1.some((r) => r.psite === '') : null,
      sites: rows1 ? rows1.filter((r) => r.psite !== '').length : null,
      mrna: in3 ? in3.has(tf) : null,
      inModel: tfLevel.has(tf) || sitesUsed.has(tf),
      tfLevelSource: tfLevel.get(tf) ?? null,
      seriesSource: seriesSource.get(tf) ?? null,
      sitesUsed: sitesUsed.get(tf) ?? 0,
      targets: targets.get(tf) ?? 0,
      input4Targets: in4 ? (in4Targets.get(tf) ?? 0) : null,
    }
  })
}

export interface ProvenanceInputs {
  input1: Input1Row[] | null
  input3: Map<string, Float64Array> | null
  input4: Edge[] | null
  /** input4 is left out on purpose: the network is stored by reference (schema 1.1). */
  byReference: boolean
  /** Why an input is unknown (absent or unreadable), one line each. */
  notes: string[]
}

/** The copied run inputs (provenance/inputs/input{1,3,4}.csv), each null when absent or unreadable. */
export async function provenanceInputs(b: LoadedBundle): Promise<ProvenanceInputs> {
  const notes: string[] = []
  const byReference = b.meta.network?.byReference ?? false
  const read = async <T>(name: string, parse: (t: string) => T): Promise<T | null> => {
    const path = `provenance/inputs/${name}.csv`
    if (!b.fileEntry(path)) {
      notes.push(name === 'input4' && byReference ? `${path} is not in this bundle on purpose: the network is stored by reference (its licence or the study does not allow a copy).` : `${path} is not in this bundle.`)
      return null
    }
    try {
      return parse(await b.text(path))
    } catch (e) {
      notes.push(`${path} could not be read (${(e as Error).message}).`)
      return null
    }
  }
  const [input1, input3, input4] = await Promise.all([read('input1', readInput1), read('input3', readInput3), read('input4', readInput4)])
  return { input1, input3, input4, byReference, notes }
}
