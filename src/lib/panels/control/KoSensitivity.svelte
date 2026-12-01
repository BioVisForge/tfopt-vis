<script lang="ts">
  /** Targets most sensitive to a single knockout: max peak_effect over their TFs, top 25 (TFOpt figures.py; audit F16). */
  import { Plot, BarX, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import { SEL, current } from '../common'
  import { koRows, type Ko } from '../../derive/control-ko'
  import { app } from '../../ui/state.svelte'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let rows = $state.raw<Ko[] | null>(null)
  $effect(() => {
    koRows(bundle).then((r) => (rows = r))
  })
  const per = $derived.by(() => {
    const m = new Map<string, { mrna: string; peak: number; tf: string; n: number }>()
    for (const r of rows ?? []) {
      if (r.peak === null) continue
      const e = m.get(r.mrna)
      if (!e) m.set(r.mrna, { mrna: r.mrna, peak: r.peak, tf: r.tf, n: 1 })
      else {
        e.n++
        if (r.peak > e.peak) Object.assign(e, { peak: r.peak, tf: r.tf })
      }
    }
    return [...m.values()].sort((a, b) => b.peak - a.peak)
  })
  const top = $derived(per.slice(0, 25))
  const sel = $derived(current([...new Set((rows ?? []).map((r) => r.mrna))], app.ctx.target))
  const bars = $derived(top.map((r) => ({ ...r, lbl: `${r.tf}`, s: r.mrna === sel ? 'selected' : 'other' })))
  $effect(() => {
    report.rows = per.map((r) => ({ mrna: r.mrna, max_peak_effect: r.peak, tf: r.tf, n_tfs: r.n }))
    report.notes = [
      `Per target, the largest peak effect max_t |baseline − knockout| over its TFs (knockout_effects.peak_effect), top 25 as TFOpt’s figure; label: the TF whose removal has that effect. Click a bar to select the target.`,
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <Plot height={Math.max(140, 22 * top.length + 60)} grid x={{ label: 'Max peak effect over TFs' }} y={{ type: 'band', label: '', domain: topDown(top.map((r) => r.mrna)) }} color={{ scheme: { selected: SEL.selected, other: SEL.other } }}>
    <BarX data={bars} x="peak" y="mrna" fill="s" onclick={(_e: Event, d: any) => app.setCtx('target', d.mrna)} />
    <Text data={bars} x="peak" y="mrna" text="lbl" dx={-4} textAnchor="end" fill="white" fontSize={10} />
  </Plot>
{/if}
