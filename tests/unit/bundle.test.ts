import { describe, expect, it } from 'vitest'
import { BundleRefused, LoadedBundle } from '../../src/lib/model/bundle'
import { ContractError } from '../../src/lib/contracts/index'
import { coreTables, contractTables } from '../../src/lib/contracts/tables'
import { num, str, rows } from '../../src/lib/transforms/table'
import { folderSource, zipSource } from './helpers'

const refusal = async (name: string) => {
  try {
    await LoadedBundle.open(zipSource(name))
  } catch (e) {
    return e as Error
  }
  throw new Error(`${name} opened but should have been refused`)
}

describe('loading the synthetic TFOpt bundle', () => {
  it('opens zip and folder forms identically, verified, every contract table present', async () => {
    const z = await LoadedBundle.open(zipSource('synthetic'))
    const f = await LoadedBundle.open(folderSource('synthetic'))
    const nested = await LoadedBundle.open(folderSource('synthetic', 'download/extra/'))
    for (const b of [z, f, nested]) {
      expect(b.verifyState).toBe('verified')
      expect(b.problems).toEqual([])
      expect(b.warnings).toEqual([])
      expect(b.meta.bundleId).toBe(z.meta.bundleId)
    }
    expect(z.checks.length).toBe(z.meta.files.length)
    expect(z.checks.every((c) => c.ok)).toBe(true)
    for (const t of contractTables(z.contract)) expect(z.hasTable(t.name), t.name).toBe(true)
    expect(contractTables(z.contract).filter((t) => t.kind === 'tables')).toHaveLength(28)
    expect(z.meta.tfoptVersion).toBe('0.2.0')
    expect(z.meta.modelVariant).toBe('clip')
    expect(z.meta.config.loss_type).toBe(0)
    expect(z.unknownTables()).toEqual([])
  })
  it('the other runs record their transform and loss', async () => {
    for (const [name, transform, loss] of [['synthetic-none', 'none', 0], ['synthetic-softplus', 'softplus', 0], ['synthetic-l2', 'clip', 5]] as const) {
      const b = await LoadedBundle.open(zipSource(name))
      expect(b.verifyState).toBe('verified')
      expect(b.meta.modelVariant).toBe(transform)
      expect(b.meta.config.prediction_transform).toBe(transform)
      expect(b.meta.config.loss_type).toBe(loss)
    }
  })
  it('records no user or machine path (the fixtures run with relative paths)', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    expect(b.meta.config.input1).toBe('data/input1.csv')
    expect(b.meta.config.results_dir).toBe('results')
    expect(JSON.stringify(b.meta)).not.toMatch(/\/home\/|\/Users\/|\/tmp\/|[A-Z]:\\/)
  })
  it('decodes tables with the contract dtypes; null stays null (component of a TF-level row)', async () => {
    const b = await LoadedBundle.open(zipSource('synthetic'))
    const rw = await b.table('regulator_weights')
    const comp = str(rw, 'component')
    // TFA, TFB, TFC TF-level rows; TFD has no series and is excluded with its edge
    expect(comp.filter((c) => c === null).length).toBe(3)
    expect(comp.includes('')).toBe(false)
    const src = str(rw, 'source')
    expect(src.filter((s, i) => comp[i] === null)).toEqual(['protein', 'protein', 'mrna'])
    expect(str(rw, 'tf')).not.toContain('TFD')
    const ms = await b.table('multistart')
    expect(ms.columns.start.dtype).toBe('int64')
    expect(ms.columns.selected.dtype).toBe('bool')
    const conv = await b.table('convergence')
    expect(conv.columns.kkt_passed.dtype).toBe('bool')
    // 4 targets × 2 TF slots (G2, G3, G4 have two TFs) + 7 β (TFA 3, TFB 1, TFC 3)
    const arr = await b.array('multistart_params')
    expect(arr.shape).toEqual([4, 15])
    const ts = await b.table('tf_series')
    expect(ts.columns.value.dtype).toBe('float64')
  })
})

describe('null is not 0', () => {
  it('keeps nulls in float, bool and string columns', async () => {
    const b = await LoadedBundle.open(zipSource('variants/nulls'))
    expect(b.verifyState).toBe('verified')
    const obs = await b.table('observed')
    expect(Number.isNaN(num(obs, 'value')[1])).toBe(true)
    expect(obs.columns.value.valid![1]).toBe(0)
    expect(rows(obs, ['value'], [1])[0].value).toBeNull()
    const ko = await b.table('knockout_effects')
    expect(rows(ko, ['delta_auc'], [0])[0].delta_auc).toBeNull()
    const conv = await b.table('convergence')
    expect(conv.columns.kkt_passed.values[0]).toBeNull()
    expect(conv.columns.kkt_passed.values[1]).not.toBeNull()
  })
})

describe('integrity: refused unless opened unverified', () => {
  it('tampered file: sha256 mismatch, refused, file named', async () => {
    const e = await refusal('variants/tampered')
    expect(e).toBeInstanceOf(BundleRefused)
    expect((e as BundleRefused).problems.map((p) => [p.kind, p.path])).toContainEqual(['sha256', 'tables/knockout_effects.parquet'])
    const b = await LoadedBundle.open(zipSource('variants/tampered'), { unverified: true })
    expect(b.verifyState).toBe('unverified')
    expect(b.verified).toBe(false)
  })
  it('a listed file that is absent: refused, file named', async () => {
    const e = (await refusal('variants/missing-listed-file')) as BundleRefused
    expect(e.problems).toEqual([expect.objectContaining({ kind: 'absent', path: 'tables/curve_similarity.parquet' })])
  })
  it('wrong dtype: refused', async () => {
    const e = (await refusal('variants/wrong-dtype')) as BundleRefused
    expect(e.problems.map((p) => p.kind)).toContain('dtype')
    expect(e.problems[0].message).toMatch(/edge_weights\.alpha/)
  })
  it('null in a non-nullable column: refused', async () => {
    const e = (await refusal('variants/null-in-nonnullable')) as BundleRefused
    expect(e.problems).toEqual([expect.objectContaining({ kind: 'nullability' })])
    expect(e.problems[0].message).toMatch(/edge_weights\.tf/)
  })
})

describe('warnings only', () => {
  it('unlisted extra file', async () => {
    const b = await LoadedBundle.open(zipSource('variants/unlisted-file'))
    expect(b.verifyState).toBe('verified')
    expect(b.warnings.join()).toMatch(/notes\/extra\.txt/)
  })
  it('non-core table absent with a reason in manifest.missing: no warning, reason available', async () => {
    const b = await LoadedBundle.open(zipSource('variants/noncore-missing-listed'))
    expect(b.warnings).toEqual([])
    expect(b.hasTable('regulatory_load')).toBe(false)
    expect(b.missingReason('regulatory_load')).toMatch(/tfopt-vis test/)
  })
  it('non-core table absent without a reason: warning', async () => {
    const b = await LoadedBundle.open(zipSource('variants/noncore-missing-unlisted'))
    expect(b.warnings.join()).toMatch(/regulatory_load/)
  })
  it('newer minor (1.1) with an extra table and column: opens with a notice', async () => {
    const b = await LoadedBundle.open(zipSource('variants/newer-minor'))
    expect(b.verifyState).toBe('verified')
    expect(b.notices.join()).toMatch(/1\.1 is newer/)
    expect(b.unknownTables().map((f) => f.table)).toEqual(['future_table'])
    const m = await b.table('metrics')
    expect(m.columns.future_column).toBeDefined()
  })
})

describe('hard refusals (no unverified open)', () => {
  it('unsupported major 2.0', async () => {
    const e = await refusal('variants/schema-2')
    expect(e).toBeInstanceOf(ContractError)
    expect((e as ContractError).kind).toBe('unsupported-version')
    expect(e.message).toMatch(/supports major version\(s\) 1/)
    await expect(LoadedBundle.open(zipSource('variants/schema-2'), { unverified: true })).rejects.toBeInstanceOf(ContractError)
  })
  it('bundle_schema as a number', async () => {
    const e = (await refusal('variants/schema-number')) as ContractError
    expect(e.kind).toBe('invalid-manifest')
    expect(e.message).toMatch(/must be a string/)
  })
  it('core table missing', async () => {
    const e = (await refusal('variants/core-missing')) as ContractError
    expect(e.kind).toBe('missing-core')
    expect(e.details).toEqual(['edge_weights'])
    expect(coreTables('1.0')).toContain('edge_weights')
  })
  it('not a bundle', async () => {
    const { MemorySource } = await import('../../src/lib/sources/memory')
    expect(() => new MemorySource('x', { 'a.txt': new Uint8Array([1]) })).toThrow(/not a TFOpt run bundle/)
  })
})
