<script lang="ts">
  /** Range and mean of the observed values per target (audit B21). Ported from kinopt-vis panels/inputs/Range.svelte (see NOTICE). */
  import { Plot, RuleX, Dot } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, type TargetPoint } from '../../derive/targets'
  import { SEL, current } from '../common'
  import { app } from '../../ui/state.svelte'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let pts = $state.raw<TargetPoint[] | null>(null)
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const rows = $derived.by(() => {
    const by = new Map<string, number[]>()
    const missing = new Map<string, number>()
    for (const p of pts ?? []) {
      if (p.obs === null) missing.set(p.key, (missing.get(p.key) ?? 0) + 1)
      else (by.get(p.key) ?? by.set(p.key, []).get(p.key)!).push(p.obs)
    }
    return [...by.entries()].map(([target, v]) => ({ target, min: Math.min(...v), max: Math.max(...v), mean: v.reduce((s, x) => s + x, 0) / v.length, n: v.length, missing: missing.get(target) ?? 0 })).sort((a, b) => a.mean - b.mean)
  })
  const sel = $derived(current(rows.map((r) => r.target), app.ctx.target))
  $effect(() => {
    report.rows = rows
    report.notes = ['Min–max of the observed values per target with the mean (dot), sorted by the mean; the selected target is highlighted. Missing points are counted in the data view (never 0).']
  })
</script>

{#if !pts}<Loading />{:else}
  <Plot height={260} grid x={{ type: 'band', label: '', domain: rows.map((r) => r.target), tickRotate: -40 }} y={{ label: 'Observed level' }} marginBottom={80}>
    <RuleX data={rows} x="target" y1="min" y2="max" stroke="#9ecae1" strokeWidth={8} />
    <Dot data={rows} x="target" y="mean" fill={(d: any) => (d.target === sel ? SEL.selected : SEL.other)} r={4} />
  </Plot>
{/if}
