<script lang="ts">
  /**
   * Regulatory effect per TF (regulatory_effect_summary; audit B7): signed AUC of the TF-level term vs the sites, the
   * effective AUC and peak, the complete flag. Adapted from kinopt-vis activity/Summary.
   */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, rows as tableRows, str } from '../../transforms/table'
  import { SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  type Metric = 'parts' | 'effective_signed_auc' | 'effective_absolute_auc' | 'effective_peak_abs'
  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let t = $state.raw<Table | null>(null)
  let metric = $state(ps.get<Metric>('metric', 'parts'))
  $effect(() => ps.set('metric', metric))
  $effect(() => {
    bundle.table('regulatory_effect_summary').then((x) => (t = x))
  })
  const LABEL: Record<Metric, string> = {
    parts: 'Signed AUC: TF-level term vs sites (min)',
    effective_signed_auc: 'Signed AUC of A_i(t) (min)',
    effective_absolute_auc: 'AUC of |A_i(t)| (min)',
    effective_peak_abs: 'Peak |A_i(t)|',
  }
  const all = $derived.by(() => {
    if (!t) return []
    const T = str(t, 'tf'), C = bool(t, 'complete'), P = num(t, 'protein_signed_auc'), S = num(t, 'phosphosite_signed_auc'), ES = num(t, 'effective_signed_auc'), EA = num(t, 'effective_absolute_auc'), EP = num(t, 'effective_peak_abs')
    const v = (x: number) => (Number.isFinite(x) ? x : null)
    return Array.from({ length: t.rows }, (_, i) => ({ tf: T[i]!, complete: C[i], protein_signed_auc: v(P[i]), phosphosite_signed_auc: v(S[i]), effective_signed_auc: v(ES[i]), effective_absolute_auc: v(EA[i]), effective_peak_abs: v(EP[i]) }))
  })
  const label = (r: { tf: string; complete: boolean | null }) => (r.complete === false ? `${r.tf} (incomplete)` : r.tf)
  const order = $derived([...all].sort((a, b) => (b.effective_absolute_auc ?? -Infinity) - (a.effective_absolute_auc ?? -Infinity)).map(label))
  const parts = $derived(
    all.flatMap((r) => [
      { y: label(r), tf: r.tf, part: 'TF-level term (protein / mRNA)', v: r.protein_signed_auc },
      { y: label(r), tf: r.tf, part: 'sites', v: r.phosphosite_signed_auc },
    ]).filter((p) => p.v !== null),
  )
  const single = $derived(all.filter((r) => metric !== 'parts' && r[metric] !== null).map((r) => ({ y: label(r), v: r[metric as Exclude<Metric, 'parts'>] as number, sel: r.tf === app.ctx.tf ? 'selected' : 'other' })))
  $effect(() => {
    report.rows = t ? tableRows(t) : []
    const inc = all.filter((r) => r.complete === false).map((r) => r.tf)
    report.notes = [
      `Per TF (regulatory.analyze): signed AUC (trapezoid over minutes) of the TF-level term β_i0·X_i (protein row or mRNA fallback) and of the sites Σ_s β_is·S_is; the effective AUC and peak are those of A_i(t). ${all.length} TFs, largest |AUC| first.`,
      ...(inc.length ? [`Incomplete (a component with β ≠ 0 has no series; values missing): ${inc.join(', ')}.`] : []),
    ]
  })
</script>

{#if !t}<Loading />{:else}
  <label>Show <select bind:value={metric}>{#each Object.entries(LABEL) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></label>
  {#if metric === 'parts'}
    <Plot height={Math.max(140, 22 * order.length + 60)} grid x={{ label: LABEL.parts }} y={{ type: 'band', label: '', domain: order }} color={{ scheme: { 'TF-level term (protein / mRNA)': '#009E73', sites: '#56B4E9' }, legend: true }}>
      <BarX data={parts} x="v" y="y" fill="part" />
      <RuleX data={[0]} stroke="var(--tov-ink-2)" />
    </Plot>
  {:else}
    <Plot height={Math.max(140, 22 * order.length + 60)} grid x={{ label: LABEL[metric] }} y={{ type: 'band', label: '', domain: order }} color={{ scheme: { selected: SEL.selected, other: SEL.other } }}>
      <BarX data={single} x="v" y="y" fill="sel" />
      <RuleX data={[0]} stroke="var(--tov-ink-2)" />
    </Plot>
  {/if}
{/if}
