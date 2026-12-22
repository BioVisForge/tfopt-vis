<script lang="ts">
  /**
   * Residual diagnostics, pooled or for the selected target: histogram + KDE, normal Q-Q, ACF, cumulative (audit F11, B2).
   * Ported from kinopt-vis panels/fit/ResidDiag.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, RectY, RuleY, RuleX, AreaY } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, currentTarget, type TargetPoint } from '../../derive/targets'
  import { acf, qq } from '../../transforms/residuals'
  import { smoothDensity1d } from '../../transforms/kde'
  import { histogram, symlogTicks } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let scope = $state(ps.get<'all' | 'target'>('scope', 'all'))
  $effect(() => ps.set('scope', scope))
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const key = $derived(pts ? currentTarget(pts, app.ctx.target) : '')
  const sel = $derived((pts ?? []).filter((p) => p.resid !== null && (scope === 'all' || p.key === key)))
  const r = $derived(sel.map((p) => p.resid!))
  const bins = $derived(histogram(r, 20))
  const binW = $derived(bins.length ? bins[0].x2 - bins[0].x1 : 1)
  const density = $derived.by(() => {
    if (r.length < 2) return []
    // KDE scaled to density units (area 1) so it overlays the density histogram
    const k = smoothDensity1d(r)
    let area = 0
    for (let i = 1; i < k.x.length; i++) area += ((k.density[i] + k.density[i - 1]) / 2) * (k.x[i] - k.x[i - 1])
    return k.x.map((x, i) => ({ x, d: k.density[i] / (area || 1) }))
  })
  const hist = $derived(bins.map((b) => ({ ...b, density: b.count / (r.length * binW) })))
  const q = $derived(qq(r))
  const qline = $derived(q.points.length ? [q.points[0], q.points[q.points.length - 1]].map((p) => ({ x: p.theoretical, y: q.line.intercept + q.line.slope * p.theoretical })) : [])
  const byTarget = $derived.by(() => {
    const m = new Map<string, TargetPoint[]>()
    for (const p of sel) (m.get(p.key) ?? m.set(p.key, []).get(p.key)!).push(p)
    for (const s of m.values()) s.sort((a, b) => a.time - b.time)
    return m
  })
  // ACF per target (time order), averaged over targets for the pooled view
  const ac = $derived.by(() => {
    const series = [...byTarget.values()].map((s) => s.map((p) => p.resid!))
    if (!series.length) return []
    const n = Math.min(...series.map((s) => s.length))
    if (n < 2) return []
    const per = series.map((s) => acf(s, n - 1, 0.03))
    return per[0].map((row, k) => ({ lag: k, acf: per.reduce((s, a) => s + (a[k]?.acf ?? NaN), 0) / per.length, band: row.band }))
  })
  const cum = $derived.by(() => {
    const out: { target: string; time: number; cum: number }[] = []
    for (const [target, s] of byTarget) {
      let c = 0
      for (const p of s) out.push({ target, time: p.time, cum: (c += p.resid!) })
    }
    return out
  })
  const tmax = $derived(Math.max(1, ...sel.map((p) => p.time)))
  $effect(() => {
    report.rows = sel.map((p) => ({ target: p.key, time: p.time, residual: p.resid }))
    report.notes = [
      `${scope === 'all' ? 'All targets pooled' : `Selected target ${key}`}: n = ${r.length} residuals (observed − estimated).`,
      'Histogram: 20 bins, density, with a Gaussian KDE (Silverman bandwidth). Q-Q: plotting positions i/(n+1) and the standardized line, as statsmodels qqplot(line="s"). ACF: statsmodels acf with a Bartlett band at α = 0.03, averaged over targets when pooled, band from the first target. Cumulative: running sum of residuals over time (minutes) per target.',
    ]
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Residuals of <select bind:value={scope}><option value="all">all targets</option><option value="target">the selected target ({bundle.names.label(key)})</option></select></label>
  <div class="grid">
    <Plot height={220} grid x={{ label: 'Residual' }} y={{ label: 'Density' }}>
      <RectY data={hist} x1="x1" x2="x2" y1={0} y2="density" fill="#9ecae1" stroke="white" />
      <Line data={density} x="x" y="d" stroke="#0072B2" strokeWidth={1.6} />
      <RuleX data={[0]} stroke="var(--tov-ink-2)" />
    </Plot>
    <Plot height={220} grid x={{ label: 'Theoretical quantile (normal)' }} y={{ label: 'Sample quantile' }}>
      <Line data={qline} x="x" y="y" stroke="#D55E00" />
      <Dot data={q.points} x="theoretical" y="sample" r={2.5} fill="#0072B2" />
    </Plot>
    <Plot height={220} grid x={{ label: 'Lag (time points)' }} y={{ label: 'Autocorrelation', domain: [-1, 1] }}>
      <AreaY data={ac.filter((d) => d.lag > 0)} x="lag" y1={(d: any) => -d.band} y2="band" fill="#0072B2" opacity={0.15} />
      <RuleY data={[0]} stroke="var(--tov-ink-2)" />
      <RuleX data={ac} x="lag" y1={0} y2="acf" stroke="var(--tov-ink)" />
      <Dot data={ac} x="lag" y="acf" r={3} fill="var(--tov-ink)" />
    </Plot>
    <Plot height={220} grid x={{ type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' }} y={{ label: 'Cumulative residual' }} color={{ legend: false }}>
      <RuleY data={[0]} stroke="var(--tov-ink-2)" />
      <Line data={cum} x="time" y="cum" z="target" stroke="target" />
    </Plot>
  </div>
{/if}
<style>.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }</style>
