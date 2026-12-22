import type { BundleMeta, FileEntry, InputMeta, InputTimes, InputValues } from '../../model/types'
import type { VendoredContract, VersionAdapter } from './types'

const s = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const rec = (v: unknown): Record<string, any> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : null)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
const inputsOf = (v: unknown): InputMeta[] =>
  (Array.isArray(v) ? v : []).map((i: any) => ({ name: i.name, sha256: i.sha256, bytes: n(i.bytes), copied: !!i.copied, path: s(i.path), description: s(i.description) }))
const timesOf = (v: any): InputTimes => ({ unit: String(v.time_unit), times: v.times, minutes: v.times_min })
const valuesOf = (v: any): InputValues => ({ type: String(v.value_type), baseline: n(v.baseline), noReference: strings(v.no_reference) })

/** By minor: 1.1 only adds to 1.0 (tables, columns, manifest fields), and each bundle is checked against its own. */
const CONTRACTS: VendoredContract[] = [
  { contract: '1.0', provisional: false },
  { contract: '1.1', provisional: false },
]

/** TFOpt bundle_schema 1.x. */
export const adapterV1: VersionAdapter = {
  id: 'v1',
  major: 1,
  maxKnownMinor: CONTRACTS.length - 1,
  contractFor: (minor) => CONTRACTS[Math.min(minor, CONTRACTS.length - 1)],
  toMeta(m): BundleMeta {
    const files: FileEntry[] = (m.files ?? []).map((f: any) => ({
      path: f.path,
      sha256: f.sha256,
      bytes: f.bytes,
      kind: f.kind,
      table: s(f.table) ?? undefined,
      rows: n(f.rows) ?? undefined,
      columns: Array.isArray(f.columns) ? f.columns.map((c: any) => ({ name: c.name, dtype: c.dtype, unit: s(c.unit), nullable: c.nullable ?? true })) : undefined,
      array: f.array ? { name: s(f.array.name) ?? f.path.replace(/^.*\//, '').replace(/\.npy$/, ''), dtype: s(f.array.dtype) ?? undefined, shape: f.array.shape, axes: f.array.axes } : undefined,
    }))
    const p = m.producer ?? {}
    const net = rec(m.network_provenance), study = rec(m.study), signs = rec(m.weight_signs)
    // storage "reference" has two causes; TFOpt names the deliberate one by this warning
    const withheld = net?.licences?.no_redistribution === true || study?.network_storage === 'reference' || (m.warnings ?? []).some((w: any) => w.code === 'network_by_reference')
    return {
      schemaVersion: m.bundle_schema,
      adapter: this.id,
      bundleId: m.bundle_id,
      createdUtc: m.created_utc,
      runCreatedUtc: s(m.run_created_utc),
      tfoptVersion: p.tfopt_version,
      gitCommit: s(p.git_commit),
      gitBranch: s(p.git_branch),
      gitDirty: typeof p.git_dirty === 'boolean' ? p.git_dirty : null,
      repository: s(p.repository),
      doi: s(p.doi),
      writerVersion: s(p.bundle_writer_version),
      workflows: m.workflows,
      modelId: String(m.model.model_id),
      modelVariant: s(m.model.variant),
      modelDescription: s(m.model.description),
      config: m.config ?? {},
      configSha256: m.config_sha256,
      parameterOrderSha256: m.parameter_order_sha256,
      seeds: { startSeed: m.seeds.start_seed, baseSeed: m.seeds.base_seed, starts: m.seeds.starts ?? [] },
      selectedStart: n(m.selected_start),
      inputs: inputsOf(m.inputs),
      sourceInputs: inputsOf(m.source_inputs),
      network: net && {
        format: String(net.format), builder: s(net.ptmweave_version), inputSha256: net.input_sha256, edgesSha256: net.edges_sha256,
        licences: strings(net.licences?.licences), nonCommercial: net.licences?.non_commercial === true, noRedistribution: net.licences?.no_redistribution === true,
        sources: Object.entries(rec(net.sources) ?? {}).map(([name, x]) => ({
          name, licence: s((x as any)?.licence), scoreKind: s((x as any)?.score_kind), edgesUsed: n((x as any)?.edges_used), edgesLeftOut: n((x as any)?.edges_left_out),
        })),
        edgesUsed: n(net.edges_used), signConflicts: n(net.sign_conflicts), byReference: net.storage === 'reference' && withheld, notCopied: net.storage === 'reference' && !withheld,
      },
      unresolved: (rec(m.identifiers)?.unresolved ?? []).map((u: any) => ({ table: String(u.table), input: String(u.input), status: String(u.status), reason: String(u.reason) })),
      time: rec(m.time) && { input1: timesOf(m.time.input1), input3: timesOf(m.time.input3) },
      values: rec(m.values) && { fittedScale: String(m.values.fitted_scale), input1: valuesOf(m.values.input1), input3: valuesOf(m.values.input3) },
      study: study && { name: String(study.name), condition: String(study.condition), conditions: strings(study.conditions), layers: rec(study.layers) ?? {} },
      weightSigns: signs && { alpha: String(signs.alpha), beta: String(signs.beta) },
      files,
      missing: (m.missing ?? []).map((x: any) => ({ item: x.item, reason: x.reason })),
      skipped: (m.skipped ?? []).map((x: any) => ({ item: x.item, reason: x.reason })),
      warnings: (m.warnings ?? []).map((w: any) => ({ code: s(w.code), message: w.message })),
    }
  },
}
