import { parquetMetadata } from 'hyparquet'
import { applyContract, ContractError } from '../contracts/index'
import { checkManifestColumns, checkParquetSchema, contractTables, coreTables, tableSpec } from '../contracts/tables'
import { sha256Hex } from '../io/sha256'
import { parseNpy } from '../io/npy'
import { decodeTable } from '../workers/client'
import type { DataSource } from '../sources/types'
import { enqueueRender } from '../ui/renderQueue'
import { spanAsync } from '../perf/spans'
import { buildNames, NO_NAMES, type Names } from './names'
import type { BundleMeta, FileCheck, FileEntry, NpyArray, Problem, Table, VerifyState } from './types'

/**
 * Integrity problems found while opening: the bundle is refused unless the caller opens it unverified
 * (decision 3 of docs/design/MAPPING.md).
 */
export class BundleRefused extends Error {
  constructor(readonly label: string, readonly problems: Problem[]) {
    super(`${label}: ${problems.length} integrity problem(s): ${problems.slice(0, 3).map((p) => p.message).join('; ')}${problems.length > 3 ? '; …' : ''}`)
  }
}

/**
 * TFOpt writes a missing table as the item "table <name>" (bundle/build.py); other items are named plainly ("logs",
 * "resim"). A bare table name is accepted too.
 */
export function missingItemIs(item: string, name: string): boolean {
  return item === `table ${name}` || item === name
}

export interface Inspection {
  meta: BundleMeta
  contract: string
  provisional: boolean
  notices: string[]
  /** Integrity problems (refuse unless opened unverified). */
  problems: Problem[]
  /** Not integrity problems, but shown: unlisted files, tables absent without a reason in manifest.missing. */
  warnings: string[]
  checks: FileCheck[]
}

/**
 * Inspect a bundle before it opens: manifest schema (hard refusal), core tables (hard refusal), then every listed
 * file present with its sha256 and size, and every table's columns, dtypes and nullability against tables.json.
 */
export async function inspectBundle(source: DataSource, onProgress?: (done: number, total: number) => void): Promise<Inspection> {
  let manifest: unknown
  try {
    manifest = JSON.parse(new TextDecoder().decode(await source.read('manifest.json')))
  } catch (e) {
    throw new ContractError(`manifest.json could not be read: ${(e as Error).message}`, 'unreadable')
  }
  const { meta, contract, provisional, notices } = applyContract(manifest)
  const listed = new Map(meta.files.map((f) => [f.path, f]))
  const tableEntries = meta.files.filter((f) => f.table && f.path.endsWith('.parquet'))
  const listedTables = new Set(tableEntries.map((f) => f.table!))

  const missingCore = coreTables(contract).filter((t) => !listedTables.has(t))
  if (missingCore.length)
    throw new ContractError(`Core table(s) missing: ${missingCore.join(', ')}. A TFOpt bundle always has its core tables.`, 'missing-core', missingCore)

  const warnings: string[] = []
  const present = new Set(source.list())
  const unlisted = [...present].filter((p) => p !== 'manifest.json' && !listed.has(p))
  if (unlisted.length) warnings.push(`File(s) not listed in the manifest (ignored): ${unlisted.join(', ')}`)
  for (const spec of contractTables(contract)) {
    if (spec.kind !== 'tables' || listedTables.has(spec.name)) continue
    const why = [...meta.missing, ...meta.skipped].find((x) => missingItemIs(x.item, spec.name))
    if (!why) warnings.push(`Table “${spec.name}” is absent and manifest.missing gives no reason (the contract requires one).`)
  }

  const problems: Problem[] = []
  const checks: FileCheck[] = []
  let done = 0
  for (const f of meta.files) {
    if (!present.has(f.path)) {
      problems.push({ kind: 'absent', path: f.path, message: `${f.path} is listed in the manifest but absent` })
      checks.push({ path: f.path, expected: f.sha256, actual: null, ok: false, error: 'absent' })
      onProgress?.(++done, meta.files.length)
      continue
    }
    const bytes = await source.read(f.path)
    const actual = await spanAsync('sha256', f.path, () => sha256Hex(bytes))
    const ok = actual === f.sha256
    checks.push({ path: f.path, expected: f.sha256, actual, ok })
    if (!ok) problems.push({ kind: 'sha256', path: f.path, message: `${f.path}: sha256 does not match the manifest` })
    else if (bytes.byteLength !== f.bytes) problems.push({ kind: 'size', path: f.path, message: `${f.path}: ${bytes.byteLength} bytes, the manifest says ${f.bytes}` })
    const spec = f.table ? tableSpec(contract, f.table) : undefined
    if (spec && f.path.endsWith('.parquet')) {
      // the manifest lists columns for kind 'table' (resim tables carry only table and rows)
      if (f.kind === 'table') problems.push(...checkManifestColumns(f, spec))
      try {
        problems.push(...checkParquetSchema(parquetMetadata(bytes) as any, f, spec))
      } catch (e) {
        problems.push({ kind: 'columns', path: f.path, message: `${f.path}: not a readable Parquet file (${(e as Error).message})` })
      }
    }
    onProgress?.(++done, meta.files.length)
  }
  return { meta, contract, provisional, notices, problems, warnings, checks }
}

/** An opened bundle: validated manifest, adapted metadata, lazy table/array access. */
export class LoadedBundle {
  private tables = new Map<string, Promise<Table>>()
  private arrays = new Map<string, Promise<NpyArray>>()
  readonly meta: BundleMeta
  readonly contract: string
  readonly provisional: boolean
  readonly notices: string[]
  readonly warnings: string[]
  readonly problems: Problem[]
  readonly checks: FileCheck[]
  readonly verifyState: VerifyState
  /** id → gene symbol, for text only (empty for schema 1.0). */
  names: Names = NO_NAMES

  constructor(readonly source: DataSource, ins: Inspection) {
    this.meta = ins.meta
    this.contract = ins.contract
    this.provisional = ins.provisional
    this.notices = ins.notices
    this.warnings = ins.warnings
    this.problems = ins.problems
    this.checks = ins.checks
    this.verifyState = ins.problems.length ? 'unverified' : 'verified'
  }

  /**
   * Inspect and open. Integrity problems refuse the bundle (BundleRefused) unless `unverified` is true; manifest,
   * version and core-table errors always refuse (ContractError).
   */
  static async open(source: DataSource, opts: { unverified?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<LoadedBundle> {
    const ins = await inspectBundle(source, opts.onProgress)
    if (ins.problems.length && !opts.unverified) throw new BundleRefused(source.label, ins.problems)
    const b = new LoadedBundle(source, ins)
    try {
      b.names = await buildNames(b)
    } catch (e) {
      // only a bundle opened unverified can have an unreadable core table: its panels say so, labels stay ids
      if (b.verified) throw e
    }
    return b
  }

  get label(): string {
    return this.source.label
  }

  get verified(): boolean {
    return this.verifyState === 'verified'
  }

  /** Entry of a table (tables/ or resim/ Parquet file) by name. */
  tableEntry(name: string): FileEntry | undefined {
    return this.meta.files.find((f) => f.table === name && f.path.endsWith('.parquet'))
  }

  hasTable(name: string, columns: string[] = []): boolean {
    const e = this.tableEntry(name)
    if (!e) return false
    return columns.every((c) => this.columnsOf(name).includes(c))
  }

  /**
   * Column names of a table: from the manifest, or, for tables the manifest lists without columns (resim/), from the
   * contract (the Parquet schema was checked against it when the bundle opened).
   */
  columnsOf(name: string): string[] {
    const e = this.tableEntry(name)
    if (!e) return []
    if (e.columns) return e.columns.map((c) => c.name)
    return tableSpec(this.contract, name)?.columns.map((c) => c.name) ?? []
  }

  /** Tables in the bundle that the vendored contract does not know (a newer minor). */
  unknownTables(): FileEntry[] {
    const known = new Set(contractTables(this.contract).map((t) => t.name))
    return this.meta.files.filter((f) => f.table && f.path.endsWith('.parquet') && !known.has(f.table))
  }

  arrayEntry(name: string): FileEntry | undefined {
    return this.meta.files.find((f) => f.kind === 'array' && (f.array?.name === name || f.path === `arrays/${name}.npy`))
  }

  fileEntry(path: string): FileEntry | undefined {
    return this.meta.files.find((f) => f.path === path)
  }

  /** Reason from the manifest's missing/skipped lists, if any. */
  missingReason(item: string): string | null {
    const m = [...this.meta.missing, ...this.meta.skipped].find((x) => missingItemIs(x.item, item))
    return m ? m.reason : null
  }

  /**
   * Decoded table (cached). In the browser each caller is resolved in its own frame (render queue), so panels
   * waiting on the same table render one after another instead of in one long synchronous update.
   */
  table(name: string): Promise<Table> {
    const p = this.tableRaw(name)
    if (typeof window === 'undefined') return p
    return p.then((t) => new Promise<Table>((res) => enqueueRender(() => res(t))))
  }

  /** Start decoding a table in the worker without waiting for it. */
  prefetch(name: string): void {
    if (this.tableEntry(name)) this.tableRaw(name).catch(() => {})
  }

  private tableRaw(name: string): Promise<Table> {
    let p = this.tables.get(name)
    if (!p) {
      const e = this.tableEntry(name)
      if (!e) return Promise.reject(new Error(`table ${name} is not in this bundle`))
      const spec = tableSpec(this.contract, name)
      const entry: FileEntry = { ...e, columns: e.columns ?? spec?.columns.map((c) => ({ name: c.name, dtype: c.dtype, unit: c.unit ?? null, nullable: c.nullable })) }
      p = this.source.read(e.path).then((buf) => decodeTable(buf, name, e.path, entry))
      this.tables.set(name, p)
    }
    return p
  }

  array(name: string): Promise<NpyArray> {
    let p = this.arrays.get(name)
    if (!p) {
      const e = this.arrayEntry(name)
      if (!e) return Promise.reject(new Error(`array ${name} is not in this bundle`))
      p = this.source.read(e.path).then(parseNpy)
      this.arrays.set(name, p)
    }
    return p
  }

  async text(path: string): Promise<string> {
    return new TextDecoder().decode(await this.source.read(path))
  }

  async json<T = unknown>(path: string): Promise<T> {
    return JSON.parse(await this.text(path)) as T
  }
}
