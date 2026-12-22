/**
 * The tables part of the TFOpt contract (contracts/tfopt/<version>/tables.json): which tables are core, their
 * columns, dtypes and nullability, and the checks of a bundle's tables against it (as TFOpt's `check_bundle`:
 * columns, dtypes and nullability).
 */
import tables10 from '../../../contracts/tfopt/1.0/tables.json'
import tables11 from '../../../contracts/tfopt/1.1/tables.json'
import type { ColumnMeta, Dtype, FileEntry, Problem } from '../model/types'

export interface ColumnSpec {
  name: string
  dtype: Dtype
  nullable: boolean
  unit?: string
  description?: string
}
export interface TableSpec {
  name: string
  core: boolean
  description: string
  columns: ColumnSpec[]
  /** 'tables' for tables/<name>.parquet, 'resim' for resim/<name>.parquet */
  kind: 'tables' | 'resim'
}

interface ContractTables {
  bundle_schema: string
  tables: Record<string, { core?: boolean; description: string; columns: ColumnSpec[] }>
  resim: Record<string, { description: string; columns: ColumnSpec[] }>
  arrays: Record<string, { description: string; dtype: string; axes: string[] }>
}

const CONTRACTS: Record<string, ContractTables> = {
  '1.0': tables10 as unknown as ContractTables,
  '1.1': tables11 as unknown as ContractTables,
}

export function contractTables(contract: string): TableSpec[] {
  const c = CONTRACTS[contract]
  if (!c) return []
  return [
    ...Object.entries(c.tables).map(([name, t]) => ({ name, core: !!t.core, description: t.description, columns: t.columns, kind: 'tables' as const })),
    ...Object.entries(c.resim ?? {}).map(([name, t]) => ({ name, core: false, description: t.description, columns: t.columns, kind: 'resim' as const })),
  ]
}

export function tableSpec(contract: string, name: string): TableSpec | undefined {
  return contractTables(contract).find((t) => t.name === name)
}

export function coreTables(contract: string): string[] {
  return contractTables(contract).filter((t) => t.core).map((t) => t.name)
}

export function arraySpecs(contract: string): Record<string, { description: string; dtype: string; axes: string[] }> {
  return CONTRACTS[contract]?.arrays ?? {}
}

/** The manifest's column list of a table against the contract: every contract column, with the same dtype. */
export function checkManifestColumns(entry: FileEntry, spec: TableSpec): Problem[] {
  const have = new Map((entry.columns ?? []).map((c) => [c.name, c]))
  const out: Problem[] = []
  for (const c of spec.columns) {
    const m = have.get(c.name)
    if (!m) out.push({ kind: 'columns', path: entry.path, message: `column “${c.name}” of ${spec.name} is not listed in the manifest` })
    else if (m.dtype !== c.dtype) out.push({ kind: 'dtype', path: entry.path, message: `${spec.name}.${c.name}: manifest says ${m.dtype}, the contract says ${c.dtype}` })
  }
  return out
}

/** Parquet physical/logical type → contract dtype (null if it is none of the four). */
export function parquetDtype(el: { type?: string; converted_type?: string; logical_type?: { type?: string; bitWidth?: number } }): Dtype | null {
  switch (el.type) {
    case 'DOUBLE':
      return 'float64'
    case 'INT64': {
      const lt = el.logical_type?.type
      if (lt && lt !== 'INTEGER') return null
      return 'int64'
    }
    case 'BOOLEAN':
      return 'bool'
    case 'BYTE_ARRAY': {
      const lt = el.logical_type?.type
      return lt === 'STRING' || el.converted_type === 'UTF8' ? 'string' : null
    }
    default:
      return null
  }
}

interface ParquetMetaLike {
  schema: { name: string; type?: string; converted_type?: string; logical_type?: { type?: string }; num_children?: number }[]
  row_groups: { columns: { meta_data?: { path_in_schema: string[]; statistics?: { null_count?: bigint | number } } }[] }[]
}

/**
 * The Parquet file of a table against the contract: every contract column present with the contract dtype, and no
 * null in a non-nullable column (from the column chunks' null counts, which pyarrow always writes).
 * Columns the contract does not know are ignored (a newer minor may add them).
 */
export function checkParquetSchema(meta: ParquetMetaLike, entry: FileEntry, spec: TableSpec): Problem[] {
  const leaves = new Map(meta.schema.filter((e) => !e.num_children).map((e) => [e.name, e]))
  const nulls = new Map<string, number | null>()
  for (const rg of meta.row_groups)
    for (const c of rg.columns) {
      const md = c.meta_data
      if (!md) continue
      const name = md.path_in_schema[0]
      const nc = md.statistics?.null_count
      const prev = nulls.get(name)
      nulls.set(name, nc === undefined || prev === null ? null : (prev ?? 0) + Number(nc))
    }
  const out: Problem[] = []
  for (const c of spec.columns) {
    const el = leaves.get(c.name)
    if (!el) {
      out.push({ kind: 'columns', path: entry.path, message: `${spec.name}: column “${c.name}” is missing from the Parquet file` })
      continue
    }
    const d = parquetDtype(el)
    if (d !== c.dtype) out.push({ kind: 'dtype', path: entry.path, message: `${spec.name}.${c.name}: Parquet type ${el.logical_type?.type ?? el.converted_type ?? el.type} is not the contract dtype ${c.dtype}` })
    const nc = nulls.get(c.name)
    if (!c.nullable && nc !== undefined && nc !== null && nc > 0)
      out.push({ kind: 'nullability', path: entry.path, message: `${spec.name}.${c.name} is not nullable but has ${nc} null value(s)` })
  }
  return out
}

/** Columns of a contract table as the manifest-style column list (for tables the manifest lists without columns). */
export function specColumns(spec: TableSpec): ColumnMeta[] {
  return spec.columns.map((c) => ({ name: c.name, dtype: c.dtype, unit: c.unit ?? null, nullable: c.nullable }))
}
