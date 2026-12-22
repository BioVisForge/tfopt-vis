/**
 * The app's internal data model. Panels see only these types, never the raw manifest of a
 * specific bundle_schema version: version adapters (src/lib/contracts/adapters) map each
 * supported schema version onto this model.
 *
 * Adapted from phoskintime-vis src/lib/model/types.ts (see NOTICE).
 */

export type ColumnValues = Float64Array | (string | null)[] | (boolean | null)[]

export type Dtype = 'float64' | 'int64' | 'string' | 'bool'

/** A decoded table, column-oriented. Numeric nulls are NaN in `values` and 0 in `valid`. */
export interface Column {
  name: string
  dtype: Dtype
  unit: string | null
  values: ColumnValues
  /** For numeric columns: valid[i] === 0 means the value is null (a gap, never zero). */
  valid?: Uint8Array
}

export interface Table {
  name: string
  path: string
  rows: number
  columns: Record<string, Column>
}

export interface NpyArray {
  dtype: string
  shape: number[]
  fortranOrder: boolean
  data: Float64Array | Float32Array | Int32Array | BigInt64Array | Uint8Array
}

export interface ColumnMeta {
  name: string
  dtype: Dtype
  unit: string | null
  nullable: boolean
}

export interface FileEntry {
  path: string
  sha256: string
  bytes: number
  kind: 'provenance' | 'table' | 'array' | 'resim'
  /** Tables (tables/ and resim/*.parquet): the table name. */
  table?: string
  rows?: number
  columns?: ColumnMeta[]
  array?: { name: string; dtype?: string; shape?: number[]; axes?: string[] }
}

export interface Reasoned {
  item: string
  reason: string
}

export interface InputMeta {
  name: string
  sha256: string
  bytes: number | null
  copied: boolean
  path: string | null
  description: string | null
}

/** The TF → target network of a run (schema 1.1: manifest.network_provenance). */
export interface NetworkMeta {
  format: string
  builder: string | null
  /** Hash of the entity list the network was built from: equal values do not mean equal networks. */
  inputSha256: string
  /** Hash of the edge table: the network's identity. */
  edgesSha256: string
  licences: string[]
  nonCommercial: boolean
  noRedistribution: boolean
  sources: { name: string; licence: string | null; scoreKind: string | null; edgesUsed: number | null; edgesLeftOut: number | null }[]
  edgesUsed: number | null
  signConflicts: number | null
  /** The network's files and input4 are left out on purpose (licence, or the study's choice): named by sha256 only. */
  byReference: boolean
  /** The network's files are not in the bundle because TFOpt could not copy them (missing or changed since the run). */
  notCopied: boolean
}

export interface InputTimes {
  /** Declared unit of the input's time columns (s, min, h). */
  unit: string
  times: number[]
  minutes: number[]
}

export interface InputValues {
  /** Declared kind of value (linear_fc, log2_fc, intensity, log2_intensity; mixed for a study whose sheets differ). */
  type: string
  baseline: number | null
  noReference: string[]
}

export interface BundleMeta {
  schemaVersion: string
  adapter: string
  bundleId: string
  createdUtc: string
  runCreatedUtc: string | null
  tfoptVersion: string
  gitCommit: string | null
  gitBranch: string | null
  gitDirty: boolean | null
  repository: string | null
  doi: string | null
  writerVersion: string | null
  workflows: string[]
  modelId: string
  /** The prediction transform of the run (clip, none, softplus). */
  modelVariant: string | null
  modelDescription: string | null
  config: Record<string, unknown>
  configSha256: string
  parameterOrderSha256: string
  seeds: { startSeed: number; baseSeed: number; starts: number[] }
  selectedStart: number | null
  /** The tables the model read. */
  inputs: InputMeta[]
  // schema 1.1; empty or null for 1.0
  /** The files the user gave. */
  sourceInputs: InputMeta[]
  network: NetworkMeta | null
  /** Input rows left out because they have no canonical id. */
  unresolved: { table: string; input: string; status: string; reason: string }[]
  time: { input1: InputTimes; input3: InputTimes } | null
  values: { fittedScale: string; input1: InputValues; input3: InputValues } | null
  /** Only for a run of a study folder. */
  study: { name: string; condition: string; conditions: string[]; layers: Record<string, unknown> } | null
  /** What the signs of α and β mean, as TFOpt words it. */
  weightSigns: { alpha: string; beta: string } | null
  files: FileEntry[]
  missing: Reasoned[]
  skipped: Reasoned[]
  warnings: { code: string | null; message: string }[]
}

/** verified: every check passed; unverified: opened on request despite integrity problems. */
export type VerifyState = 'verified' | 'unverified'

export interface FileCheck {
  path: string
  expected: string
  actual: string | null
  ok: boolean
  error?: string
}

/** An integrity problem: the bundle is refused unless the user opens it unverified. */
export interface Problem {
  kind: 'sha256' | 'size' | 'absent' | 'dtype' | 'nullability' | 'columns'
  path: string
  message: string
}
