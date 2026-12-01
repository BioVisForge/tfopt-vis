<script lang="ts">
  /**
   * Time alignment of the selected TF's input1 series (audit B6): the raw MS-grid series (line + dots) and the values the
   * model used at the RNA times (markers: copied ■, PCHIP-interpolated ◆, input3 mRNA fallback ▲). New panel, built
   * from the plot wrappers as kinopt-vis activity/Series.
   */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot } from '../../plot'
  import type { PanelProps } from '../types'
  import { current, symlogTicks, fmt } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import type { Alignment, Input1Row } from '../../resim/align'
  import { alignmentFor, alignmentRule, INPUT1, loadInput1, tfSeriesRowsOf, type TfSeriesRow } from '../../derive/activity-alignment'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let ts = $state.raw<TfSeriesRow[] | null>(null)
  let input1 = $state.raw<Input1Row[] | null>(null)
  let why = $state<string | null>(null)
  let scale = $state(ps.get<'symlog' | 'linear'>('scale', 'symlog'))
  $effect(() => ps.set('scale', scale))
  $effect(() => {
    Promise.all([bundle.table('tf_series'), loadInput1(bundle)]).then(([t, r]) => {
      why = r.why
      input1 = r.rows
      ts = tfSeriesRowsOf(t)
    })
  })
  const cfg = $derived(bundle.meta.config)
  const ms = $derived(Array.isArray(cfg.ms_time_points) ? (cfg.ms_time_points as unknown[]).map(Number) : null)
  const rnaCfg = $derived(Array.isArray(cfg.time_points) ? (cfg.time_points as unknown[]).map(Number) : null)
  const rna = $derived(rnaCfg ?? [...new Set((ts ?? []).map((r) => r.time))].sort((a, b) => a - b))
  const alignment = $derived((typeof cfg.ms_alignment === 'string' ? cfg.ms_alignment : null) as string | null)
  const tfs = $derived([...new Set((ts ?? []).map((r) => r.tf))].sort())
  const k = $derived(current(tfs, app.ctx.tf))
  const res = $derived(ts ? alignmentFor(k, ts, input1, ms, rna, (alignment ?? 'by_time') as Alignment) : null)
  const SYM = { copied: 'square', 'interpolated (PCHIP)': 'diamond', 'input3 (RNA grid, no alignment)': 'triangle', tf_series: 'circle' } as const
  const used = $derived((res?.used ?? []).filter((r) => r.value !== null))
  const tmax = $derived(Math.max(1, ...rna, ...(ms ?? [])))
  const x = $derived(scale === 'symlog' ? { type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' } : { label: 'Time (min)' })
  $effect(() => {
    if (!res) return
    report.rows = [
      ...res.raw.map((r) => ({ tf: k, component: r.component, label: r.label, grid: 'MS', time: r.time, value: r.value, kind: 'input1 (MS grid)', ms_index: null, tf_series: null })),
      ...res.used.map((r) => ({ tf: k, component: r.component, label: r.label, grid: 'RNA', time: r.time, value: r.value, kind: r.kind, ms_index: r.msIndex, tf_series: r.tfSeries })),
    ]
    const nInt = res.used.filter((r) => r.kind === 'interpolated (PCHIP)').length
    const nCopy = res.used.filter((r) => r.kind === 'copied').length
    report.notes = [
      `${alignmentRule(alignment)} input1 is on the MS grid (${ms ? `${ms.length} points, ${ms[0]}…${ms[ms.length - 1]} min` : 'not recorded in the manifest'}), the model on the RNA grid (${rna.length} points, ${rna[0]}…${rna[rna.length - 1]} min).`,
      input1
        ? `${k}: line + dots = input1 on the MS grid; markers at the RNA times = the values the model used: ■ copied (${nCopy}), ◆ interpolated (${nInt}), ▲ input3 mRNA fallback (RNA grid, no alignment).${res.maxDiff !== null ? ` Recomputed vs resim/tf_series: max |Δ| = ${fmt(res.maxDiff, 3)}.` : ''}`
        : `${why ?? `${INPUT1} unavailable`}: only the run’s resim/tf_series values (●) are shown, not the raw MS-grid series.`,
      ...res.notes,
    ]
  })
</script>

{#if !ts || !res}<Loading />{:else}
  <label>Time axis <select bind:value={scale}><option value="symlog">symlog</option><option value="linear">linear</option></select></label>
  <Plot height={280} grid {x} y={{ label: `Series of ${k}` }} color={{ legend: true }}>
    <Line data={res.raw} x="time" y="value" z="label" stroke="label" strokeOpacity={0.6} />
    <Dot data={res.raw.filter((r) => r.value !== null)} x="time" y="value" fill="label" r={2} fillOpacity={0.6} />
    <!-- series not aligned (input3 fallback, or tf_series without input1): dashed, on the RNA grid -->
    <Line data={res.used.filter((r) => r.kind === 'input3 (RNA grid, no alignment)' || r.kind === 'tf_series')} x="time" y="value" z="label" stroke="label" strokeDasharray="4 3" strokeOpacity={0.7} />
    <Dot data={used.filter((r) => r.kind !== 'interpolated (PCHIP)')} x="time" y="value" stroke="label" fill="label" strokeWidth={1.6} r={5} symbol={(r: any) => SYM[r.kind as keyof typeof SYM]} />
    <Dot data={used.filter((r) => r.kind === 'interpolated (PCHIP)')} x="time" y="value" stroke="label" fill="var(--tov-surface)" strokeWidth={1.8} r={6} symbol="diamond" />
  </Plot>
  <p class="key">■ copied from the MS grid · ◆ (open) PCHIP-interpolated · ▲ input3 mRNA, RNA grid, no alignment{input1 ? '' : ' · ● resim/tf_series'}</p>
{/if}
<style>.key { margin: 2px 0 0; font-size: var(--tov-text-xs); color: var(--tov-ink-2); }</style>
