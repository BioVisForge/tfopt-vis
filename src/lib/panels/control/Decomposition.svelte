<script lang="ts">
  /** Observed, estimated and each TF's contribution α_ji·A_i(t) of the selected target (audit B9). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, RuleY } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import { current, symlogTicks, targetsOf } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let tabs = $state.raw<{ co: Table; ec: Table; obs: Table; est: Table } | null>(null)
  let topk = $state(ps.get('topk', 8))
  $effect(() => ps.set('topk', topk))
  $effect(() => {
    Promise.all([bundle.table('contributions'), bundle.table('edge_contributions'), bundle.table('observed'), bundle.table('estimated')]).then(([co, ec, obs, est]) => (tabs = { co, ec, obs, est }))
  })
  const targets = $derived(tabs ? targetsOf(tabs.ec) : [])
  const target = $derived(current(targets, app.ctx.target))
  /** Rank of each TF of the target by edge_contributions.absolute_auc (1 = largest; missing last). */
  const ranks = $derived.by(() => {
    const m = new Map<string, { rank: number; auc: number | null }>()
    if (!tabs) return m
    const { ec } = tabs
    const M = str(ec, 'mrna'), T = str(ec, 'tf'), A = num(ec, 'absolute_auc')
    const rows: { tf: string; auc: number | null }[] = []
    for (let i = 0; i < ec.rows; i++) if (M[i] === target) rows.push({ tf: T[i]!, auc: Number.isFinite(A[i]) ? A[i] : null })
    rows.sort((a, b) => (b.auc ?? -Infinity) - (a.auc ?? -Infinity)).forEach((r, i) => m.set(r.tf, { rank: i + 1, auc: r.auc }))
    return m
  })
  const contrib = $derived.by(() => {
    if (!tabs) return []
    const { co } = tabs
    const M = str(co, 'mrna'), T = str(co, 'tf'), TT = num(co, 'time'), C = num(co, 'contribution')
    const out: { tf: string; time: number; value: number | null; rank: number }[] = []
    for (let i = 0; i < co.rows; i++) if (M[i] === target) out.push({ tf: T[i]!, time: TT[i], value: Number.isFinite(C[i]) ? C[i] : null, rank: ranks.get(T[i]!)?.rank ?? Infinity })
    return out.sort((a, b) => a.rank - b.rank || a.time - b.time)
  })
  const series = (t: Table | undefined, label: string) => {
    if (!t) return []
    const M = str(t, 'mrna'), T = num(t, 'time'), V = num(t, 'value')
    const out: { time: number; value: number; series: string }[] = []
    for (let i = 0; i < t.rows; i++) if (M[i] === target && Number.isFinite(V[i])) out.push({ time: T[i], value: V[i], series: label })
    return out.sort((a, b) => a.time - b.time)
  }
  const observed = $derived(series(tabs?.obs, 'observed'))
  const estimated = $derived(series(tabs?.est, 'estimated'))
  const transform = $derived(String(bundle.meta.modelVariant ?? bundle.meta.config.prediction_transform ?? 'clip'))
  const shown = $derived(contrib.filter((c) => c.rank <= topk && c.value !== null).map((c) => ({ ...c, series: `${bundle.names.label(c.tf)} (rank ${c.rank})` })))
  const tmax = $derived(Math.max(1, ...contrib.map((r) => r.time), ...observed.map((r) => r.time)))
  $effect(() => {
    report.rows = [
      ...observed.map((o) => ({ mrna: target, series: 'observed', tf: null, time: o.time, value: o.value })),
      ...estimated.map((o) => ({ mrna: target, series: 'estimated', tf: null, time: o.time, value: o.value })),
      ...contrib.map((c) => ({ mrna: target, series: 'contribution', tf: c.tf, time: c.time, value: c.value, rank_absolute_auc: Number.isFinite(c.rank) ? c.rank : null })),
    ]
    const n = new Set(contrib.map((c) => c.tf)).size
    report.notes = [
      `Target ${target || '—'}: observed (squares), estimated (line; transform “${transform}” applied to Σ_i α_ji·A_i(t)) and the contributions α_ji·A_i(t) (dashed, before the transform) of the ${Math.min(topk, n)} of ${n} TFs with the largest integrated |contribution| (edge_contributions.absolute_auc). Choose the target in the context bar.`,
      ...(contrib.some((c) => c.value === null) ? ['Some contributions are null (the TF has no activity): they are not drawn, never as 0.'] : []),
    ]
  })
</script>

{#if !tabs}<Loading />{:else}
  <label>Contributions of the top <input type="number" min="1" max="50" bind:value={topk} style="width:4em" /> TFs (by |AUC|)</label>
  <Plot zoom height={300} grid x={{ type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' }} y={{ label: 'Level / contribution' }} color={{ legend: true }}>
    <RuleY data={[0]} stroke="var(--tov-ink-2)" />
    <Line data={shown} x="time" y="value" z="series" stroke="series" strokeWidth={1.4} strokeDasharray="4 2" />
    <Line data={estimated} x="time" y="value" stroke="var(--tov-ink)" strokeWidth={2.2} />
    <Dot data={observed} x="time" y="value" fill="var(--tov-ink)" symbol="square" r={3} />
  </Plot>
  <p class="legend">line: estimated · squares: observed · dashed: contributions α·A(t)</p>
{/if}
<style>.legend { font-size: var(--tov-text-xs); color: var(--tov-ink-2); margin: 0; }</style>
