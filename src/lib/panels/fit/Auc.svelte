<script lang="ts">
  /**
   * Observed AUC vs estimated AUC per target with y = x (fit_quality; TFOpt figures.py F19, audit F19). Built from the
   * scatter of kinopt-vis panels/fit/ObsVsRec.svelte (see NOTICE).
   */
  import { Plot, Dot, Line, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import { current, SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('fit_quality').then((x) => (t = x))
  })
  const all = $derived.by(() => {
    if (!t) return []
    const M = str(t, 'mrna'), C = bool(t, 'complete_fit_curve'), O = num(t, 'observed_auc'), E = num(t, 'estimated_auc')
    const v = (x: number) => (Number.isFinite(x) ? x : null)
    return Array.from({ length: t.rows }, (_, i) => ({ target: M[i]!, complete: C[i] === true, obs: v(O[i]), est: v(E[i]) }))
  })
  const rows = $derived(all.filter((r) => r.obs !== null && r.est !== null))
  const key = $derived(current(all.map((r) => r.target), app.ctx.target))
  const lo = $derived(Math.min(...rows.map((r) => Math.min(r.obs!, r.est!))))
  const hi = $derived(Math.max(...rows.map((r) => Math.max(r.obs!, r.est!))))
  const line = $derived(rows.length ? [{ x: lo, y: lo }, { x: hi, y: hi }] : [])
  // label every target when there are few, else the 10 farthest from y = x and the selected one
  const labels = $derived(rows.length <= 30 ? rows : [...rows].sort((a, b) => Math.abs(b.est! - b.obs!) - Math.abs(a.est! - a.obs!)).slice(0, 10).concat(rows.filter((r) => r.target === key)))
  $effect(() => {
    report.rows = all.map((r) => ({ target: r.target, complete_fit_curve: r.complete, observed_auc: r.obs, estimated_auc: r.est, difference: r.obs !== null && r.est !== null ? r.est - r.obs : null }))
    const miss = all.length - rows.length
    report.notes = [`AUC = trapezoid over minutes of the observed and estimated series per target (fit_quality; not normalised). Line: y = x. ${miss ? `${miss} target(s) without both AUCs are not drawn.` : ''}`.trim()]
  })
</script>

{#if !t}<Loading />{:else}
  <Plot zoom height={360} grid inset={6} aspectRatio={1} x={{ label: 'Observed AUC' }} y={{ label: 'Estimated AUC' }} color={{ scheme: { 'selected target': SEL.selected, 'other targets': SEL.other }, legend: true }}>
    <Line data={line} x="x" y="y" stroke="#555" />
    <Dot data={rows} x="obs" y="est" r={4} fill={(d: any) => (d.target === key ? 'selected target' : 'other targets')} />
    <Text data={labels} x="obs" y="est" text="target" dy={-9} fontSize={9} />
  </Plot>
{/if}
