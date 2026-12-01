<script lang="ts">
  /** Knockout effects of the selected target, sorted by ΔAUC (audit B10). Adapted from kinopt-vis ko-site (see NOTICE). */
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { current } from '../common'
  import { koRows, SIGN_NOTE, type Ko } from '../../derive/control-ko'
  import { app } from '../../ui/state.svelte'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let rows = $state.raw<Ko[] | null>(null)
  $effect(() => {
    koRows(bundle).then((r) => (rows = r))
  })
  const targets = $derived([...new Set((rows ?? []).map((r) => r.mrna))])
  const target = $derived(current(targets, app.ctx.target))
  const mine = $derived(
    (rows ?? [])
      .filter((r) => r.mrna === target)
      .sort((a, b) => (b.dAuc ?? -Infinity) - (a.dAuc ?? -Infinity))
      .map((r) => ({ ...r, dir: r.dAuc === null ? 'null' : r.dAuc >= 0 ? 'raises the target' : 'lowers the target' })),
  )
  $effect(() => {
    report.rows = mine.map((r) => ({ mrna: r.mrna, tf: r.tf, complete: r.complete, baseline_auc: r.baseline, knockout_auc: r.knockout, delta_auc: r.dAuc, delta_peak: r.dPeak, peak_effect: r.peak }))
    const nulls = mine.filter((r) => r.dAuc === null).map((r) => r.tf)
    report.notes = [
      `${SIGN_NOTE} Knockouts of target ${target || '—'} (context bar), largest ΔAUC first; baseline AUC ${mine[0]?.baseline?.toPrecision(4) ?? 'n/a'}. Click a bar to select the TF.`,
      ...(nulls.length ? [`Null effects (incomplete target): ${nulls.join(', ')}.`] : []),
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <Plot height={Math.max(120, 28 * mine.length + 70)} grid x={{ label: 'ΔAUC (baseline − knockout)' }} y={{ type: 'band', label: '', domain: topDown(mine.map((r) => r.tf)) }} color={{ scheme: { 'raises the target': '#249269', 'lowers the target': '#c23c4b' }, legend: true }}>
    <BarX data={mine.filter((r) => r.dAuc !== null)} x="dAuc" y="tf" fill="dir" onclick={(_e: Event, d: any) => app.setCtx('tf', d.tf)} />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
{/if}
