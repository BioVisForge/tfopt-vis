<script lang="ts">
  /**
   * α composition of each target mRNA: stacked shares (Σ_i α = 1), single-driver targets first, with alpha_summary's
   * counts (audit F1, B8). Adapted from kinopt-vis weights/AlphaSite.
   */
  import { untrack } from 'svelte'
  import { Plot, BarX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { alphaRows, alphaTargets, type AlphaRow } from '../../derive/weights-load'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let rows = $state.raw<AlphaRow[] | null>(null)
  let summary = $state.raw<Table | null>(null)
  let top = $state(ps.get('top', 40))
  $effect(() => ps.set('top', top))
  $effect(() => {
    const b = bundle
    Promise.all([alphaRows(b), b.hasTable('alpha_summary') ? b.table('alpha_summary') : Promise.resolve(null)]).then(([r, s]) => {
      summary = s
      rows = r
    })
  })
  const targets = $derived(alphaTargets(rows ?? [], summary))
  const shownList = $derived(targets.slice(0, Math.max(1, top)))
  const shown = $derived(new Set(shownList.map((s) => s.mrna)))
  const label = (s: { mrna: string; nRegulators: number | null; nZero: number | null }) =>
    `${s.mrna === app.ctx.target ? '▶ ' : ''}${s.mrna}${s.nRegulators !== null ? ` (${s.nRegulators} TF${s.nRegulators === 1 ? '' : 's'}${s.nZero ? `, ${s.nZero} at 0` : ''})` : ''}`
  const labels = $derived(new Map(targets.map((s) => [s.mrna, label(s)])))
  const data = $derived((rows ?? []).filter((r) => shown.has(r.mrna) && Number.isFinite(r.alpha)).map((r) => ({ ...r, y: labels.get(r.mrna)!, regulator: bundle.names.label(r.tf) })))
  $effect(() => {
    report.rows = (rows ?? []).map((r) => {
      const s = targets.find((x) => x.mrna === r.mrna)
      return { mrna: r.mrna, tf: r.tf, alpha: Number.isFinite(r.alpha) ? r.alpha : null, alpha_sum: s ? s.sum : null, n_regulators: s?.nRegulators ?? null, n_zero_alpha: s?.nZero ?? null }
    })
    const off = targets.filter((s) => Math.abs(s.sum - 1) > 1e-6)
    report.notes = [
      `Each bar is one target mRNA; segments are its TFs’ α, which sum to 1 (labels: n_regulators and zero α from alpha_summary). Sorted by the largest share (single-driver targets first); ${Math.min(top, targets.length)} of ${targets.length} targets.${off.length ? ` Σα differs from 1 by more than 1e-6 at: ${off.map((s) => s.mrna).join(', ')}.` : ''}`,
      ...(summary ? [] : ['alpha_summary is not in this bundle: the counts are left out.']),
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <label>Targets <input type="number" min="1" max="500" bind:value={top} style="width:5em" /></label>
  <Plot height={Math.max(140, 22 * shown.size + 70)} grid x={{ label: 'α (stacked, Σ = 1)', domain: [0, 1] }} y={{ type: 'band', label: '', domain: shownList.map((s) => labels.get(s.mrna)!) }} color={{ legend: true }}>
    <BarX data={data} x="alpha" y="y" fill="regulator" stroke="white" strokeWidth={0.5} />
  </Plot>
{/if}
