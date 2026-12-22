<script lang="ts">
  /**
   * Observed vs estimated of the selected target (or every target) with a residual strip (audit P1, P2, N1, B1).
   * Adapted from kinopt-vis panels/fit/Site.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, RuleY } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, type TargetPoint } from '../../derive/targets'
  import { current, symlogTicks } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let scale = $state(ps.get<'symlog' | 'linear'>('scale', 'symlog'))
  let scope = $state(ps.get<'target' | 'all'>('scope', 'target'))
  $effect(() => ps.set('scale', scale))
  $effect(() => ps.set('scope', scope))
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const targets = $derived([...new Set((pts ?? []).map((p) => p.key))])
  const key = $derived(current(targets, app.ctx.target))
  const rows = $derived((pts ?? []).filter((p) => scope === 'all' || p.key === key).map((p) => ({ ...p, name: bundle.names.label(p.key) })))
  const tmax = $derived(Math.max(1, ...rows.map((r) => r.time)))
  const x = $derived(scale === 'symlog' ? { type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' } : { label: 'Time (min)' })
  const one = $derived(scope === 'target')
  $effect(() => {
    report.rows = rows.map((r) => ({ target: r.key, time: r.time, observed: r.obs, estimated: r.est, residual: r.resid }))
    report.notes = [`Residual = observed − estimated (TFOpt's Residuals sheet). Missing observations are gaps (never 0). Prediction transform of this run: ${bundle.meta.modelVariant ?? '—'} (with "none" estimated values can be negative; with "clip" a negative sum shows as 0).`]
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Show <select bind:value={scope}><option value="target">selected target ({bundle.names.label(key)})</option><option value="all">all targets</option></select></label>
  <label>Time axis <select bind:value={scale}><option value="symlog">symlog</option><option value="linear">linear</option></select></label>
  <Plot zoom="fit" height={260} grid {x} y={{ label: 'Level (as fitted)' }} color={{ legend: !one }}>
    <Line data={rows.filter((r) => r.obs !== null)} x="time" y="obs" z="key" stroke={one ? 'var(--tov-ink)' : 'name'} strokeDasharray="5 3" />
    <Dot data={rows.filter((r) => r.obs !== null)} x="time" y="obs" fill={one ? 'var(--tov-ink)' : 'name'} symbol="square" r={3} />
    <Line data={rows.filter((r) => r.est !== null)} x="time" y="est" z="key" stroke={one ? '#0072B2' : 'name'} strokeWidth={2} />
  </Plot>
  <p class="legend">dashed with squares: observed · solid: estimated</p>
  <Plot height={130} grid {x} y={{ label: 'Residual' }}>
    <RuleY data={[0]} stroke="var(--tov-ink-2)" />
    <Dot data={rows.filter((r) => r.resid !== null)} x="time" y="resid" fill={one ? '#D55E00' : 'name'} r={3} />
  </Plot>
{/if}
<style>.legend { font-size: 0.75rem; color: var(--tov-ink-2); margin: 0; }</style>
