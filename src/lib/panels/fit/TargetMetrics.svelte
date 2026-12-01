<script lang="ts">
  /**
   * R², RMSE and MAE per target (audit F5 replaced, B3): which targets are fitted well or badly. With fit_quality's
   * mse / rmse / mae in the data. Adapted from kinopt-vis panels/fit/SiteMetrics.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { loadTargetPoints, targetFits, type TargetPoint } from '../../derive/targets'
  import { num, str } from '../../transforms/table'
  import { current, fmt, SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let fq = $state.raw<Table | null>(null)
  let pooled = $state.raw<number | null>(null)
  let top = $state(ps.get('top', 40))
  let metric = $state(ps.get<'rmse' | 'mae'>('metric', 'rmse'))
  $effect(() => ps.set('top', top))
  $effect(() => ps.set('metric', metric))
  $effect(() => {
    Promise.all([loadTargetPoints(bundle), bundle.hasTable('fit_quality') ? bundle.table('fit_quality') : null, bundle.hasTable('metrics') ? bundle.table('metrics') : null]).then(([p, f, m]) => {
      if (m) {
        const M = str(m, 'metric'), V = num(m, 'value')
        const i = M.indexOf('R^2')
        pooled = i >= 0 && Number.isFinite(V[i]) ? V[i] : null
      }
      fq = f
      pts = p
    })
  })
  const fits = $derived(targetFits(pts ?? []))
  const quality = $derived.by(() => {
    const m = new Map<string, { mse: number | null; rmse: number | null; mae: number | null }>()
    if (!fq) return m
    const M = str(fq, 'mrna'), MSE = num(fq, 'mse'), R = num(fq, 'rmse'), A = num(fq, 'mae')
    const v = (x: number) => (Number.isFinite(x) ? x : null)
    for (let i = 0; i < fq.rows; i++) m.set(M[i]!, { mse: v(MSE[i]), rmse: v(R[i]), mae: v(A[i]) })
    return m
  })
  const key = $derived(current(fits.map((f) => f.key), app.ctx.target))
  const byR2 = $derived([...fits].filter((f) => f.r2 !== null).sort((a, b) => a.r2! - b.r2!).slice(0, top).map((f) => ({ ...f, sel: f.key === key ? 'selected target' : 'other' })))
  const noR2 = $derived(fits.filter((f) => f.r2 === null).length)
  $effect(() => {
    report.rows = fits.map((f) => {
      const q = quality.get(f.key)
      return { target: f.key, n: f.n, r2: f.r2, rmse: f.rmse, mae: f.mae, sse: f.sse, fit_quality_mse: q?.mse ?? null, fit_quality_rmse: q?.rmse ?? null, fit_quality_mae: q?.mae ?? null }
    })
    report.notes = [
      `R² = 1 − SS_res / SS_tot of each target’s observed values, worst first; it is negative when the fit is worse than the target’s mean. ${noR2 ? `${noR2} target(s) with constant observations have no R².` : ''}`.trim(),
      `TFOpt’s own R² (metrics “R^2”${pooled !== null ? ` = ${fmt(pooled, 6)}` : ''}) is pooled over all targets and times (sklearn r2_score), not per target. fit_quality’s mse / rmse / mae are in the data view next to the viewer’s values.`,
    ]
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Targets <input type="number" min="5" max="500" bind:value={top} style="width:5em" /></label>
  <label>Error <select bind:value={metric}><option value="rmse">RMSE</option><option value="mae">MAE</option></select></label>
  <div class="two">
    <Plot height={Math.max(140, 18 * byR2.length + 50)} grid x={{ label: 'R² (1 − SS_res/SS_tot)' }} y={{ type: 'band', label: '', domain: byR2.map((r) => r.key) }} color={{ scheme: { 'selected target': SEL.selected, 'other': SEL.other } }}>
      <BarX data={byR2} x="r2" y="key" fill="sel" />
      <RuleX data={[0, 1]} stroke="var(--tov-ink-2)" strokeDasharray="3 3" />
    </Plot>
    <Plot height={Math.max(140, 18 * byR2.length + 50)} grid x={{ label: metric === 'rmse' ? 'RMSE' : 'MAE' }} y={{ type: 'band', label: '', domain: byR2.map((r) => r.key) }} color={{ scheme: { 'selected target': SEL.selected, 'other': SEL.other } }}>
      <BarX data={byR2} x={metric} y="key" fill="sel" />
    </Plot>
  </div>
{/if}
<style>.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }</style>
