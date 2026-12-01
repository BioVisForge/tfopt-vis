<script lang="ts">
  /**
   * Per-target residual profile: signed sum over time, RMSE or MAE, sorted (audit B2).
   * Adapted from kinopt-vis panels/fit/ResidSite.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, targetFits, type TargetPoint } from '../../derive/targets'
  import { current, SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let metric = $state(ps.get<'residSum' | 'rmse' | 'mae'>('metric', 'residSum'))
  let top = $state(ps.get('top', 40))
  $effect(() => ps.set('metric', metric))
  $effect(() => ps.set('top', top))
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const LABEL = { residSum: 'Σ (observed − estimated)', rmse: 'RMSE', mae: 'MAE' } as const
  const fits = $derived(targetFits(pts ?? []))
  const key = $derived(current(fits.map((f) => f.key), app.ctx.target))
  const rows = $derived([...fits].sort((a, b) => b[metric] - a[metric]).slice(0, top).map((f) => ({ ...f, sel: f.key === key ? 'selected target' : 'other' })))
  $effect(() => {
    report.rows = fits.map((f) => ({ target: f.key, n: f.n, residual_sum: f.residSum, rmse: f.rmse, mae: f.mae, sse: f.sse }))
    report.notes = [`Signed sum of observed − estimated over time (positive: the fit is too low), RMSE or MAE per target, sorted; ${Math.min(top, fits.length)} of ${fits.length} targets shown. Pick a target in the context bar to highlight it.`]
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Show <select bind:value={metric}>{#each Object.entries(LABEL) as [k, l]}<option value={k}>{l}</option>{/each}</select></label>
  <label>Targets <input type="number" min="5" max="500" bind:value={top} style="width:5em" /></label>
  <Plot height={Math.max(140, 18 * rows.length + 50)} grid x={{ label: LABEL[metric] }} y={{ type: 'band', label: '', domain: rows.map((r) => r.key) }} color={{ scheme: { 'selected target': SEL.selected, 'other': SEL.other } }}>
    <BarX data={rows} x={metric} y="key" fill="sel" />
    <RuleX data={[0]} stroke="var(--tov-ink-2)" />
  </Plot>
{/if}
