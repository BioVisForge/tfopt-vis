<script lang="ts">
  /** TF activity A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t) (tf_activity; audit B4). Adapted from kinopt-vis activity/Lines. */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, RuleY } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import { current, symlogTicks, SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let t = $state.raw<Table | null>(null)
  let scale = $state(ps.get<'symlog' | 'linear'>('scale', 'symlog'))
  $effect(() => ps.set('scale', scale))
  $effect(() => {
    bundle.table('tf_activity').then((x) => (t = x))
  })
  const rows = $derived.by(() => {
    if (!t) return []
    const K = str(t, 'tf'), T = num(t, 'time'), A = num(t, 'activity')
    return Array.from({ length: t.rows }, (_, i) => ({ tf: K[i]!, time: T[i], activity: Number.isFinite(A[i]) ? A[i] : null })).sort((a, b) => (a.tf < b.tf ? -1 : a.tf > b.tf ? 1 : a.time - b.time))
  })
  const tfs = $derived([...new Set(rows.map((r) => r.tf))])
  const k = $derived(current(tfs, app.ctx.tf))
  const tmax = $derived(Math.max(1, ...rows.map((r) => r.time)))
  const x = $derived(scale === 'symlog' ? { type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' } : { label: 'Time (min)' })
  $effect(() => {
    report.rows = rows
    const none = tfs.filter((q) => rows.filter((r) => r.tf === q).every((r) => r.activity === null))
    report.notes = [`A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t): the TF-level series X (input1 protein row, else input3 mRNA) and the TF’s own sites S, taken at the RNA times. Selected TF ${k} in colour, the others grey.${none.length ? ` No activity (a component with β ≠ 0 has no series): ${none.join(', ')}.` : ''}`]
  })
</script>

{#if !t}<Loading />{:else}
  <label>Time axis <select bind:value={scale}><option value="symlog">symlog</option><option value="linear">linear</option></select></label>
  <Plot zoom height={280} grid {x} y={{ label: 'Activity A_i(t)' }}>
    <RuleY data={[0]} stroke="var(--tov-ink-2)" />
    <Line data={rows.filter((r) => r.tf !== k)} x="time" y="activity" z="tf" stroke={SEL.muted} strokeWidth={1} />
    <Line data={rows.filter((r) => r.tf === k)} x="time" y="activity" stroke={SEL.selected} strokeWidth={2.2} />
    <Dot data={rows.filter((r) => r.tf === k && r.activity !== null)} x="time" y="activity" fill={SEL.selected} r={3} />
  </Plot>
{/if}
