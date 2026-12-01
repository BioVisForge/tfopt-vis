import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { applyContract, ContractError } from '../../src/lib/contracts/index'
import { contractTables, coreTables, tableSpec, parquetDtype } from '../../src/lib/contracts/tables'
import { FIX } from './helpers'

const manifest = () => {
  const files = unzipSync(new Uint8Array(readFileSync(`${FIX}/synthetic.tfopt.zip`)))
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
    const m = manifest()
    m.bundle_schema = '1.7'
    expect(applyContract(m).notices.join(' ')).toMatch(/newer than this viewer knows/)
    delete m.producer
    expect(() => applyContract(m)).toThrow(ContractError)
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
  it('maps Parquet types to contract dtypes', () => {
    expect(parquetDtype({ type: 'DOUBLE' })).toBe('float64')
    expect(parquetDtype({ type: 'INT64' })).toBe('int64')
    expect(parquetDtype({ type: 'BOOLEAN' })).toBe('bool')
    expect(parquetDtype({ type: 'BYTE_ARRAY', logical_type: { type: 'STRING' } })).toBe('string')
    expect(parquetDtype({ type: 'BYTE_ARRAY' })).toBeNull()
    expect(parquetDtype({ type: 'INT32' })).toBeNull()
  })
})
