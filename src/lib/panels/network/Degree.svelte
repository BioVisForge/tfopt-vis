<script lang="ts">
  /** Degree distribution of the network's TF and mRNA nodes (network_nodes; audit F22). From kinopt-vis (see NOTICE). */
  import { Plot, RectY } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('network_nodes').then((x) => (t = x))
  })
  const rows = $derived.by(() => {
    if (!t) return []
    const N = str(t, 'node'), K = str(t, 'kind'), L = str(t, 'label'), D = num(t, 'degree')
    return Array.from({ length: t.rows }, (_, i) => ({ node: N[i]!, kind: K[i]!, label: L[i], degree: D[i] }))
  })
  const kinds = $derived([...new Set(rows.map((r) => r.kind))].sort((a, b) => (a === 'TF' ? -1 : b === 'TF' ? 1 : a < b ? -1 : 1)))
  const bars = $derived.by(() => {
    const out: { kind: string; degree: number; count: number; x1: number; x2: number }[] = []
    for (const kind of kinds) {
      const ds = rows.filter((r) => r.kind === kind && Number.isFinite(r.degree)).map((r) => r.degree)
      for (const d of [...new Set(ds)].sort((a, b) => a - b)) out.push({ kind, degree: d, count: ds.filter((x) => x === d).length, x1: d - 0.4, x2: d + 0.4 })
    }
    return out
  })
  $effect(() => {
    report.rows = rows
    const n = (k: string) => rows.filter((r) => r.kind === k).length
    report.notes = [`Number of edges per node (network_nodes.degree): targets per TF (${n('TF')} TFs) and TFs per target mRNA (${n('mRNA')} targets). In the network graph the node size is 12 + 2·log1p(degree).`]
  })
</script>

{#if !t}<Loading />{:else}
  <Plot height={220} grid fx={{ label: '', domain: kinds }} x={{ label: 'Degree', ticks: [...new Set(bars.map((b) => b.degree))], tickFormat: (d: number) => String(d) }} y={{ label: 'Nodes' }} color={{ scheme: { TF: '#56B4E9', mRNA: '#E69F00' }, legend: true }}>
    <RectY data={bars} x1="x1" x2="x2" y1={0} y2="count" fx="kind" fill="kind" />
  </Plot>
{/if}
