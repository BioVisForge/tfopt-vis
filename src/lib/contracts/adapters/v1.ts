import type { BundleMeta, FileEntry } from '../../model/types'
import type { VersionAdapter } from './types'

const s = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** TFOpt bundle_schema 1.x. */
export const adapterV1: VersionAdapter = {
  id: 'v1',
  major: 1,
  maxKnownMinor: 0,
  contract: '1.0',
  provisional: false,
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
      inputs: (m.inputs ?? []).map((i: any) => ({ name: i.name, sha256: i.sha256, bytes: n(i.bytes), copied: !!i.copied, path: s(i.path), description: s(i.description) })),
      files,
      missing: (m.missing ?? []).map((x: any) => ({ item: x.item, reason: x.reason })),
      skipped: (m.skipped ?? []).map((x: any) => ({ item: x.item, reason: x.reason })),
      warnings: (m.warnings ?? []).map((w: any) => ({ code: s(w.code), message: w.message })),
    }
  },
}
