<script lang="ts">
  /** Activating and suppressing AUC per TF as diverging bars, in the table's order (TFOpt figures.py; audit F18). */
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { SEL, current } from '../common'
  import { loadRows, incompleteNote, type LoadRow } from './load'
  import { app } from '../../ui/state.svelte'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let data = $state.raw<LoadRow[] | null>(null)
  $effect(() => {
    loadRows(bundle).then((x) => (data = x))
  })
  // TFOpt's colours (figures.py): green activating, red suppressing
  const COL = { activating: '#249269', suppressing: '#c23c4b' }
  const tfs = $derived((data ?? []).map((r) => r.tf))
  const selTf = $derived(current(tfs, app.ctx.tf))
  const bars = $derived(
    (data ?? []).flatMap((r) => [
      ...(r.act !== null ? [{ tf: r.tf, kind: 'activating', value: r.act }] : []),
      ...(r.supp !== null ? [{ tf: r.tf, kind: 'suppressing', value: r.supp }] : []),
    ]),
  )
  $effect(() => {
    report.rows = (data ?? []).map((r) => ({ tf: r.tf, activating_auc: r.act, suppressing_auc: r.supp, total_load_auc_abs: r.load }))
    report.notes = [
      `Per TF, Σ over its targets of AUC(max(c, 0)) (activating, right) and AUC(min(c, 0)) (suppressing, left; ≤ 0), c = α_ji·A_i(t); TFs in regulatory_load order (by total load). Selected TF: ${selTf || '—'} (outlined, ▶ on the axis). Click a bar to select a TF.`,
      ...incompleteNote(data ?? []),
    ]
  })
</script>

{#if !data}<Loading />{:else}
  <Plot height={Math.max(140, 24 * tfs.length + 70)} grid x={{ label: '← suppressing AUC · activating AUC →' }} y={{ type: 'band', label: '', domain: topDown(tfs), tickFormat: (d: string) => (d === selTf ? `▶ ${d}` : d) }} color={{ scheme: COL, legend: true }}>
    <BarX data={bars} x="value" y="tf" fill="kind" onclick={(_e: Event, d: any) => app.setCtx('tf', d.tf)} />
    <BarX data={bars.filter((d) => d.tf === selTf)} x="value" y="tf" fill="transparent" stroke={SEL.selected} strokeWidth={2} />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
{/if}
