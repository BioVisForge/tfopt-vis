import { describe, expect, it } from 'vitest'
import { availability } from '../../src/lib/panels/availability'
import { PANELS } from '../../src/lib/panels/registry'
import { LoadedBundle } from '../../src/lib/model/bundle'
import { contractTables } from '../../src/lib/contracts/tables'
import type { PanelDef } from '../../src/lib/panels/types'
import { SECTIONS } from '../../src/lib/ui/state.svelte'
import { zipSource } from './helpers'

const def = (over: Partial<PanelDef>): PanelDef =>
  ({ id: 'x', title: 'x', topic: 'diag', requires: [], minSchema: '1.0', source: { fn: null, audit: [] }, description: '', component: null as never, ...over }) as PanelDef

describe('panel availability is driven by bundle contents', () => {
  it('enables when tables and columns exist, otherwise quotes the manifest reason', async () => {
    const b = await LoadedBundle.open(zipSource('variants/noncore-missing-listed'))
    expect(availability(def({ requires: [{ table: 'knockout_effects', columns: ['delta_auc'] }] }), b).ok).toBe(true)
    const na = availability(def({ requires: [{ table: 'regulatory_load' }] }), b)
    expect(na.ok).toBe(false)
    expect(na.reason).toMatch(/^Manifest: “removed for a tfopt-vis test”/)
    expect(availability(def({ requires: [{ table: 'knockout_effects', columns: ['nope'] }] }), b).reason).toMatch(/lacks column\(s\): nope/)
    expect(availability(def({ arrays: ['nope'] }), b).reason).toMatch(/Array “nope” is not in this bundle/)
    expect(availability(def({ minSchema: '1.1' }), b).reason).toMatch(/Needs bundle schema 1.1/)
  })
})

describe('registry', () => {
  it('ids are unique; every required table and column is in the contract; every panel names its audit source and a section', () => {
    const ids = PANELS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    const tables = new Map(contractTables('1.0').map((t) => [t.name, new Set(t.columns.map((c) => c.name))]))
    const sections = new Set<string>(SECTIONS.map((s) => s.id))
    for (const p of PANELS) {
      expect(sections.has(p.topic), p.id).toBe(true)
      for (const r of p.requires) {
        expect(tables.has(r.table), `${p.id}: ${r.table}`).toBe(true)
        for (const c of r.columns ?? []) expect(tables.get(r.table)!.has(c), `${p.id}: ${r.table}.${c}`).toBe(true)
      }
      expect(p.source.audit.length, p.id).toBeGreaterThan(0)
    }
  })
  it('every panel of every synthetic bundle is available', async () => {
    for (const fx of ['synthetic', 'synthetic-none', 'synthetic-softplus', 'synthetic-l2']) {
      const b = await LoadedBundle.open(zipSource(fx))
      for (const p of PANELS) expect(availability(p, b), `${fx} ${p.id}`).toEqual({ ok: true, reason: null })
    }
  })
})
