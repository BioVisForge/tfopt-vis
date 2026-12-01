<script lang="ts">
  /** Target × TF grid of α (edge_weights; audit F1, B8); empty cell = no edge, never 0. Adapted from kinopt-vis weights/AlphaMatrix. */
  import { untrack } from 'svelte'
  import { Plot, Cell } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { alphaRows, alphaTargets, vertexClass, type AlphaRow } from '../../derive/weights-load'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report, mode = 'value' }: PanelProps & { mode?: 'value' | 'vertex' } = $props()
  const ps = usePanelState(untrack(() => bundle))
  let rows = $state.raw<AlphaRow[] | null>(null)
  let summary = $state.raw<Table | null>(null)
  let tol = $state(ps.get('tol', 1e-8))
  $effect(() => ps.set('tol', tol))
  $effect(() => {
    const b = bundle
    Promise.all([alphaRows(b), mode === 'vertex' && b.hasTable('alpha_summary') ? b.table('alpha_summary') : Promise.resolve(null)]).then(([r, s]) => {
      summary = s
      rows = r
    })
  })
  const targets = $derived([...new Set((rows ?? []).map((r) => r.mrna))])
  const tfs = $derived([...new Set((rows ?? []).map((r) => r.tf))].sort())
  // a missing α is an empty cell, like a missing edge
  const cells = $derived((rows ?? []).filter((r) => Number.isFinite(r.alpha)).map((r) => ({ ...r, cls: vertexClass(r.alpha, tol) })))
  $effect(() => {
    report.rows = (rows ?? []).map((c) => ({ mrna: c.mrna, tf: c.tf, alpha: Number.isFinite(c.alpha) ? c.alpha : null, ...(mode === 'vertex' ? { class: Number.isFinite(c.alpha) ? vertexClass(c.alpha, tol) : null } : {}) }))
    if (mode === 'vertex') {
      const n0 = cells.filter((c) => c.cls === 'α = 0').length, n1 = cells.filter((c) => c.cls === 'α = 1').length
      const tg = summary ? alphaTargets(rows ?? [], summary) : []
      const z = tg.reduce((s, t) => s + (t.nZero ?? 0), 0)
      report.notes = [
        `α at a vertex of the simplex (within ${tol}): ${n0} edge(s) at α = 0, ${n1} at α = 1, ${cells.length - n0 - n1} interior. Many α = 0 edges mean the optimum sits on the boundary (a vertex solution); a target with one TF always has α = 1. Empty cells: no edge.`,
        ...(summary ? [`alpha_summary (TFOpt’s own count): ${z} zero α over ${tg.length} targets.`] : []),
      ]
    } else report.notes = ['α of every TF → target edge (α ∈ [0, 1], Σ = 1 per target); empty cells have no edge (not α = 0).']
  })
</script>

{#if !rows}<Loading />{:else}
  {#if mode === 'vertex'}<label>Tolerance <select bind:value={tol}>{#each [1e-12, 1e-10, 1e-8, 1e-6, 1e-4] as v (v)}<option value={v}>{v}</option>{/each}</select></label>{/if}
  <Plot height={Math.min(900, 18 * targets.length + 100)} x={{ type: 'band', label: 'TF', domain: tfs, tickRotate: tfs.length > 12 ? -45 : 0 }} y={{ type: 'band', label: '', domain: targets }}
    color={mode === 'vertex' ? { scheme: { 'α = 0': '#999999', interior: '#56B4E9', 'α = 1': '#0072B2' }, legend: true } : { scheme: 'viridis', domain: [0, 1], legend: true, label: 'α' }}>
    <Cell data={cells} x="tf" y="mrna" fill={mode === 'vertex' ? 'cls' : 'alpha'} inset={0.5} />
  </Plot>
{/if}
