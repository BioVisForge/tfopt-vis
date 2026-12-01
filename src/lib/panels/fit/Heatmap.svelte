<script lang="ts">
  /**
   * Target × time grid of residual, observed or estimated values (audit F3, B2). Missing values are empty cells.
   * Adapted from kinopt-vis panels/fit/Heatmap.svelte (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, Cell } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, type TargetPoint } from '../../derive/targets'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let pts = $state.raw<TargetPoint[] | null>(null)
  let mode = $state(ps.get<'resid' | 'obs' | 'est'>('mode', 'resid'))
  let max = $state(ps.get('max', 80))
  $effect(() => ps.set('mode', mode))
  $effect(() => ps.set('max', max))
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (pts = p))
  })
  const LABEL = { resid: 'Residual (observed − estimated)', obs: 'Observed', est: 'Estimated' } as const
  const all = $derived([...new Set((pts ?? []).map((p) => p.key))])
  const targets = $derived(all.slice(0, max))
  const times = $derived([...new Set((pts ?? []).map((p) => p.time))].sort((a, b) => a - b).map(String))
  const cells = $derived((pts ?? []).filter((p) => p[mode] !== null && targets.includes(p.key)).map((p) => ({ target: p.key, t: String(p.time), time: p.time, value: p[mode] as number })))
  const lim = $derived(Math.max(1e-12, ...cells.map((c) => Math.abs(c.value))))
  const color = $derived(
    mode === 'resid'
      ? { type: 'diverging', scheme: 'rdbu', domain: [-lim, lim], pivot: 0, legend: true, label: LABEL[mode] }
      : { scheme: 'viridis', legend: true, label: LABEL[mode] },
  )
  $effect(() => {
    report.rows = cells.map((c) => ({ target: c.target, time: c.time, [mode]: c.value }))
    report.notes = [`One cell per stored value; missing values are empty (never 0). Residuals use a diverging scale centred at 0 (blue: the fit is too low, red: too high). Columns are the time points in minutes, from the data. ${targets.length} of ${all.length} targets shown.`]
  })
</script>

{#if !pts}<Loading />{:else}
  <label>Value <select bind:value={mode}>{#each Object.entries(LABEL) as [k, l]}<option value={k}>{l}</option>{/each}</select></label>
  <label>Targets <input type="number" min="5" max="1000" bind:value={max} style="width:5em" /></label>
  <Plot height={Math.min(900, 16 * targets.length + 90)} x={{ type: 'band', label: 'Time (min)', domain: times }} y={{ type: 'band', label: '', domain: targets }} {color}>
    <Cell data={cells} x="t" y="target" fill="value" inset={0.5} />
  </Plot>
{/if}
