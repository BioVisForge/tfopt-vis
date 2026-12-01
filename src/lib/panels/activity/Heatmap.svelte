<script lang="ts">
  /** TF × time grid of A_i(t), diverging around 0 (tf_activity; audit B4). Adapted from kinopt-vis activity/Heatmap. */
  import { Plot, Cell } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('tf_activity').then((x) => (t = x))
  })
  const all = $derived.by(() => {
    if (!t) return []
    const K = str(t, 'tf'), T = num(t, 'time'), A = num(t, 'activity')
    return Array.from({ length: t.rows }, (_, i) => ({ tf: K[i]!, t: String(T[i]), time: T[i], activity: Number.isFinite(A[i]) ? A[i] : null }))
  })
  // a missing activity is an empty cell, never 0
  const cells = $derived(all.filter((c) => c.activity !== null))
  const times = $derived([...new Set(all.map((c) => c.time))].sort((a, b) => a - b).map(String))
  const tfs = $derived([...new Set(all.map((c) => c.tf))].sort())
  const lim = $derived(Math.max(1e-12, ...cells.map((c) => Math.abs(c.activity!))))
  $effect(() => {
    report.rows = all.map((c) => ({ tf: c.tf, time: c.time, activity: c.activity }))
    const n = all.length - cells.length
    report.notes = [`One cell per TF and RNA time point; diverging around 0 because β can be negative, so an activity can be too.${n ? ` ${n} missing activit${n === 1 ? 'y' : 'ies'}: empty cells.` : ' Missing activities would be empty cells.'}`]
  })
</script>

{#if !t}<Loading />{:else}
  <Plot height={Math.min(800, 18 * tfs.length + 90)} x={{ type: 'band', label: 'Time (min)', domain: times }} y={{ type: 'band', label: '', domain: tfs }} color={{ type: 'diverging', scheme: 'rdbu', domain: [-lim, lim], pivot: 0, legend: true, label: 'A_i(t)' }}>
    <Cell data={cells} x="t" y="tf" fill="activity" inset={0.5} />
  </Plot>
{/if}
