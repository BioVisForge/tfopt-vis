<script lang="ts">
  /**
   * Observed vs estimated, all points, with TFOpt's bands y = x ± 1.96 / 2.576 · SD(estimated − observed) (audit F4).
   * Adapted from kinopt-vis panels/fit/Gof.svelte (see NOTICE).
   */
  import { Plot, Dot, Line, Text, Brush, Rect } from '../../plot'
  import type { PanelProps } from '../types'
  import { loadTargetPoints, type TargetPoint } from '../../derive/targets'
  import { outlierLabels, residualBands } from '../../derive/fit-gof'
  import { fmt, current, CANVAS_MIN, BRUSH_SETTLE_MS, SEL } from '../common'
  import { app } from '../../ui/state.svelte'
  import Selection from '../shared/Selection.svelte'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let all = $state.raw<TargetPoint[] | null>(null)
  $effect(() => {
    loadTargetPoints(bundle).then((p) => (all = p))
  })
  const key = $derived(current([...new Set((all ?? []).map((p) => p.key))], app.ctx.target))
  const pts = $derived((all ?? []).filter((p) => p.obs !== null && p.est !== null).map((p) => ({ ...p, selected: p.key === key ? 'selected target' : 'other targets' })))
  const off = $derived(residualBands(pts))
  const lo = $derived(Math.min(...pts.map((p) => Math.min(p.obs!, p.est!))))
  const hi = $derived(Math.max(...pts.map((p) => Math.max(p.obs!, p.est!))))
  const lines = $derived.by(() => {
    const L = (k: string, o: number) => [{ x: lo, y: lo + o, k }, { x: hi, y: hi + o, k }]
    return [...L('identity', 0), ...L('+95', off.d95), ...L('-95', -off.d95), ...L('+99', off.d99), ...L('-99', -off.d99)]
  })
  const labels = $derived(outlierLabels(pts, off.d95))
  let brush = $state({ enabled: false } as { enabled: boolean; x1?: number; x2?: number; y1?: number; y2?: number })
  let settled = $state.raw<typeof brush>({ enabled: false })
  $effect(() => {
    const b = { ...brush }
    if (!b.enabled) return void (settled = b)
    const id = setTimeout(() => (settled = b), BRUSH_SETTLE_MS)
    return () => clearTimeout(id)
  })
  const chosen = $derived(settled.enabled ? pts.filter((p) => p.obs! >= settled.x1! && p.obs! <= settled.x2! && p.est! >= settled.y1! && p.est! <= settled.y2!) : [])
  $effect(() => {
    report.rows = pts.map((p) => ({ target: p.key, time: p.time, observed: p.obs, estimated: p.est, outside95: Math.abs(p.est! - p.obs!) > off.d95, outside99: Math.abs(p.est! - p.obs!) > off.d99 }))
    report.notes = [
      `Bands: y = x ± 1.96 and ± 2.576 × SD(estimated − observed) over all ${off.n} points (SD = ${fmt(off.sd, 4)}, ddof 0), TFOpt's rule (plotter.py plot_goodness_of_fit).`,
      `Each target is labelled once, at its own first point outside the 95 % band (${labels.length} target(s)); TFOpt's figure paired the first gene's points with every gene name.`,
    ]
  })
</script>

{#if !all}<Loading />{:else}
  <Plot zoom height={380} grid inset={6} aspectRatio={1} x={{ label: 'Observed' }} y={{ label: 'Estimated' }} color={{ legend: true, scheme: { 'selected target': SEL.selected, 'other targets': SEL.other } }}>
    <Line data={lines} x="x" y="y" z="k" stroke={(d: any) => (d.k === 'identity' ? '#555' : d.k.includes('95') ? '#d62728' : '#888')} strokeDasharray={(d: any) => (d.k === 'identity' ? 'none' : d.k.includes('95') ? '5 3' : '1 3')} />
    <Dot canvas={pts.length > CANVAS_MIN} data={pts} x="obs" y="est" fill="selected" r={3} opacity={0.75} />
    <Text data={labels} x="obs" y="est" text="key" dy={-9} fontSize={9} />
    {#if brush.enabled}<Rect {...brush} opacity={0.08} />{/if}
    <Brush bind:brush constrainToDomain stroke={false} />
  </Plot>
  <p class="legend">grey: identity · red dashed: ±1.96 SD · grey dotted: ±2.576 SD (SD of estimated − observed)</p>
  <Selection {bundle} ids={chosen.map((p) => `${p.key}@${p.time}`)} label="points in brush" name="gof_selection" />
{/if}
<style>.legend { font-size: 0.75rem; color: var(--tov-ink-2); margin: 0; }</style>
