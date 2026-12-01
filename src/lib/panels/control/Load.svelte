<script lang="ts">
  /** TF regulatory load: top-25 bar (F12), breadth vs load (F13), β bound pressure vs load (F14). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, BarX, Dot, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import { SEL, current } from '../common'
  import { loadRows, incompleteNote, type LoadRow } from './load'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report, view }: PanelProps & { view: 'bar' | 'breadth' | 'pressure' } = $props()
  const ps = usePanelState(untrack(() => bundle))
  let data = $state.raw<LoadRow[] | null>(null)
  let threshold = $state(ps.get('threshold', 0))
  $effect(() => ps.set('threshold', threshold))
  $effect(() => {
    loadRows(bundle).then((x) => (data = x))
  })
  const selTf = $derived(current((data ?? []).map((r) => r.tf), app.ctx.tf))
  const rows = $derived((data ?? []).map((r) => ({ ...r, sel: r.tf === selTf ? 'selected' : 'other' })))
  const top = $derived(rows.filter((r) => r.load !== null).sort((a, b) => b.load! - a.load!).slice(0, 25))
  const pick = (_e: Event, d: any) => app.setCtx('tf', d.tf)
  $effect(() => {
    report.rows = (data ?? []).map((r) => ({ tf: r.tf, n_targets: r.n, complete: r.complete, total_load_auc_abs: r.load, frac_beta_at_bound: r.frac }))
    report.notes = [
      view === 'bar'
        ? 'Total regulatory load: Σ over the TF’s targets of AUC(|α_ji·A_i(t)|) (minutes), top 25, as TFOpt’s figure. The selected TF is highlighted; click a bar to select a TF.'
        : view === 'breadth'
          ? `Number of targets (α > 0) against total load; TFs with load above ${threshold} are labelled (0 labels all). Click a point to select a TF.`
          : 'Fraction of the TF’s β components at a bound (tolerance 1e-6) against its total load: hubs whose activity is bound-limited. Click a point to select a TF.',
      ...incompleteNote(data ?? []),
    ]
  })
</script>

{#if !data}<Loading />{:else if view === 'bar'}
  <Plot height={Math.max(140, 22 * top.length + 60)} grid x={{ label: 'Total load (|AUC|)' }} y={{ type: 'band', label: '', domain: topDown(top.map((r) => r.tf)) }} color={{ scheme: { selected: SEL.selected, other: SEL.other } }}>
    <BarX data={top} x="load" y="tf" fill="sel" onclick={pick} />
  </Plot>
{:else if view === 'breadth'}
  <label>Label TFs with load above <input type="number" min="0" step="10" bind:value={threshold} style="width:6em" /></label>
  <Plot zoom height={300} grid inset={14} x={{ label: 'Number of targets' }} y={{ label: 'Total load (|AUC|)' }} color={{ scheme: { selected: SEL.selected, other: SEL.other } }}>
    <Dot data={rows.filter((r) => r.load !== null)} x="n" y="load" fill="sel" r={5} onclick={pick} />
    <Text data={rows.filter((r) => r.load !== null && r.load > threshold)} x="n" y="load" text="tf" dy={-9} fontSize={10} />
  </Plot>
{:else}
  <Plot zoom height={300} grid inset={14} x={{ label: 'Fraction of β at a bound' }} y={{ label: 'Total load (|AUC|)' }} color={{ scheme: { selected: SEL.selected, other: SEL.other } }}>
    <Dot data={rows.filter((r) => r.load !== null && r.frac !== null)} x="frac" y="load" fill="sel" r={5} onclick={pick} />
    <Text data={rows.filter((r) => r.load !== null && r.frac !== null)} x="frac" y="load" text="tf" dy={-9} fontSize={10} />
  </Plot>
{/if}
