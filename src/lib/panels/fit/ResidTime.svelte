<script lang="ts">
  /**
   * Residuals per time point across targets: bias, variance, mean |residual| (audit F11, B2).
   * Ported from kinopt-vis panels/fit/ResidTime.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, RectY, RuleY, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, residualsByTime, type TargetPoint } from '../../derive/targets'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let metric = $state(ps.get<'bias' | 'variance' | 'mae'>('metric', 'variance'))
  $effect(() => ps.set('metric', metric))
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const LABEL = { bias: 'Mean residual (bias)', variance: 'Residual variance', mae: 'Mean |residual|' } as const
  const rows = $derived(residualsByTime(pts ?? []).map((r, i) => ({ ...r, t: String(r.time), i, x1: i - 0.4, x2: i + 0.4 })))
  const top = $derived(new Set([...rows].sort((a, b) => Math.abs(b[metric]) - Math.abs(a[metric])).slice(0, 5).map((r) => r.t)))
  $effect(() => {
    report.rows = rows.map((r) => ({ time: r.time, n: r.n, bias: r.bias, variance: r.variance, mae: r.mae }))
    report.notes = ['Across targets at each time point (minutes, from the data): bias = mean of observed − estimated; variance (ddof 0, as numpy); mean |residual|. The 5 largest are highlighted. Time points are categories (spacing is not proportional to time).']
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Show <select bind:value={metric}>{#each Object.entries(LABEL) as [k, l]}<option value={k}>{l}</option>{/each}</select></label>
  <Plot height={240} grid x={{ label: 'Time (min)', ticks: rows.map((r) => r.i), tickFormat: (i: number) => rows[i]?.t ?? '', domain: [-0.6, rows.length - 0.4] }} y={{ label: LABEL[metric] }} color={{ scheme: { 'top 5': '#D55E00', 'other': '#0072B2' }, legend: true }}>
    <RectY data={rows} x1="x1" x2="x2" y1={0} y2={metric} fill={(d: any) => (top.has(d.t) ? 'top 5' : 'other')} />
    <RuleY data={[0]} stroke="var(--tov-ink-2)" />
    <Text data={rows.filter((r) => top.has(r.t))} x="i" y={metric} text={(d: any) => d[metric].toPrecision(3)} dy={-7} fontSize={9} />
  </Plot>
{/if}
