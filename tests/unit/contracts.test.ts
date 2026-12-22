import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { applyContract, ContractError } from '../../src/lib/contracts/index'
import { contractTables, coreTables, tableSpec, parquetDtype } from '../../src/lib/contracts/tables'
import { FIX } from './helpers'

const manifest = (name = 'synthetic') => {
  const files = unzipSync(new Uint8Array(readFileSync(`${FIX}/${name}.tfopt.zip`)))
  const k = Object.keys(files).find((n) => n.endsWith('manifest.json'))!
  return JSON.parse(new TextDecoder().decode(files[k]))
}

describe('contract and adapter', () => {
  it('adapts a valid 1.0 manifest into the internal model', () => {
    const r = applyContract(manifest())
    expect(r.contract).toBe('1.0')
    expect(r.provisional).toBe(false)
    expect(r.notices).toEqual([])
    expect(r.meta.workflows).toEqual(['local'])
    expect(r.meta.bundleId).toMatch(/^tfopt-[0-9a-f]{16}$/)
    expect(r.meta.seeds.starts).toHaveLength(4)
    expect(r.meta.selectedStart).not.toBeNull()
    expect(r.meta.inputs.map((i) => i.name)).toEqual(['input1', 'input3', 'input4'])
    expect(r.meta.inputs.every((i) => i.copied)).toBe(true)
    expect(r.meta.files.find((f) => f.path === 'resim/tf_series.parquet')?.table).toBe('tf_series')
  })
  it('accepts a newer minor with a notice and validates its structure', () => {
    const m = manifest('v1.1/synthetic')
    m.bundle_schema = '1.7'
    const r = applyContract(m)
    expect(r.contract).toBe('1.1')
    expect(r.notices.join(' ')).toMatch(/newer than this viewer knows \(1\.1\)/)
    delete m.producer
    expect(() => applyContract(m)).toThrow(ContractError)
  })
  it('checks each bundle against its own version: 1.1 needs its new fields, 1.0 does not', () => {
    const m = manifest('v1.1/synthetic')
    const r = applyContract(m)
    expect(r.contract).toBe('1.1')
    expect(r.notices.join(' ')).not.toMatch(/newer/)
    expect(r.meta.sourceInputs.map((i) => i.name)).toEqual(['input1', 'input3'])
    expect(r.meta.network).toMatchObject({ format: 'ptmweave-network/1', byReference: false, nonCommercial: false, edgesUsed: 8, sources: [{ name: 'input4', scoreKind: 'none' }] })
    expect(r.meta.time?.input3).toMatchObject({ unit: 'min', minutes: [5, 15, 30, 60, 90, 120, 180, 240, 360] })
    expect(r.meta.values).toMatchObject({ fittedScale: 'linear_fc', input1: { type: 'linear_fc', baseline: null } })
    expect(r.meta.weightSigns?.beta).toMatch(/negative/)
    expect(r.meta.study).toBeNull()
    delete m.network_provenance
    expect(() => applyContract(m)).toThrow(/bundle schema 1\.1/)
    const old = applyContract(manifest()).meta
    expect([old.network, old.time, old.values, old.study, old.weightSigns]).toEqual([null, null, null, null, null])
    expect([old.sourceInputs, old.unresolved]).toEqual([[], []])
  })
  it('reads a study, unmapped rows and a network stored by reference', () => {
    expect(applyContract(manifest('v1.1/synthetic-study')).meta.study).toMatchObject({ name: 'synthetic-study', condition: 'default' })
    expect(applyContract(manifest('v1.1/synthetic-l6')).meta.unresolved).toEqual([expect.objectContaining({ table: 'input3', input: 'NOT_MAPPED', status: 'unknown' })])
    expect(applyContract(manifest('v1.1/synthetic-reference')).meta.network).toMatchObject({ byReference: true, notCopied: false, noRedistribution: true })
    // the same storage value when TFOpt could not find the network's files any more
    const moved = manifest('v1.1/synthetic')
    moved.network_provenance = { ...moved.network_provenance, storage: 'reference', manifest: null }
    moved.warnings = [{ code: 'network_not_copied', message: 'the network is not available or changed since the run; referenced by sha256' }]
    expect(applyContract(moved).meta.network).toMatchObject({ byReference: false, notCopied: true })
  })
  it('rejects invalid manifests with details', () => {
    const m = manifest()
    delete m.producer
    m.files[0].sha256 = 'nothex'
    try {
      applyContract(m)
      expect.fail('should throw')
    } catch (e) {
      expect((e as ContractError).kind).toBe('invalid-manifest')
      expect((e as ContractError).details.join('\n')).toMatch(/producer/)
      expect((e as ContractError).details.join('\n')).toMatch(/files\/0\/sha256/)
    }
  })
  it('rejects a missing, numeric or malformed bundle_schema', () => {
    expect(() => applyContract({})).toThrow(/bundle_schema/)
    expect(() => applyContract({ bundle_schema: 1.0 })).toThrow(/must be a string/)
    expect(() => applyContract({ bundle_schema: 'one' })).toThrow(/bundle_schema/)
    expect(() => applyContract([])).toThrow(/not a JSON object/)
  })
  it('knows the 28 tables, 7 core, and resim/tf_series', () => {
    expect(contractTables('1.0').filter((t) => t.kind === 'tables')).toHaveLength(28)
    expect(coreTables('1.0').sort()).toEqual(['edge_weights', 'estimated', 'metrics', 'multistart', 'observed', 'regulator_weights', 'residuals'])
    expect(tableSpec('1.0', 'tf_series')?.kind).toBe('resim')
    expect(tableSpec('1.0', 'prediction_check')?.columns.map((c) => c.name)).toContain('negative')
  })
  it('1.1 adds the core table entities and keeps every 1.0 table and column', () => {
    expect(coreTables('1.1')).toContain('entities')
    for (const t of contractTables('1.0')) expect(tableSpec('1.1', t.name)!.columns.map((c) => c.name)).toEqual(expect.arrayContaining(t.columns.map((c) => c.name)))
  })
  it('maps Parquet types to contract dtypes', () => {
    expect(parquetDtype({ type: 'DOUBLE' })).toBe('float64')
    expect(parquetDtype({ type: 'INT64' })).toBe('int64')
    expect(parquetDtype({ type: 'BOOLEAN' })).toBe('bool')
    expect(parquetDtype({ type: 'BYTE_ARRAY', logical_type: { type: 'STRING' } })).toBe('string')
    expect(parquetDtype({ type: 'BYTE_ARRAY' })).toBeNull()
    expect(parquetDtype({ type: 'INT32' })).toBeNull()
  })
})
