<script lang="ts">
  /** TF × target knockout heatmap from knockout_effects: ΔAUC, Δpeak or peak effect, diverging at 0 (audit B10). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, Cell } from '../../plot'
  import type { PanelProps } from '../types'
  import { koMatrix, koRows, KO_METRICS, SIGN_NOTE, type Ko, type KoMetric } from '../../derive/control-ko'
  import { csvMarks } from '../../derive/provenance'
  import { download } from '../../export/figure'
  import { toCsv } from '../../transforms/table'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let metric = $state(ps.get<KoMetric>('metric', 'dAuc'))
  $effect(() => ps.set('metric', metric))
  let rows = $state.raw<Ko[] | null>(null)
  $effect(() => {
    koRows(bundle).then((r) => (rows = r))
  })
  const meta = $derived(KO_METRICS.find((m) => m.key === metric) ?? KO_METRICS[0])
  const cells = $derived(koMatrix((rows ?? []).map((r) => ({ mrna: r.mrna, tf: r.tf, effect: r[metric] }))))
  const tfs = $derived([...new Map(cells.map((c) => [c.tf_order, c.tf])).entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]))
  const targets = $derived([...new Map(cells.map((c) => [c.target_order, c.mrna])).entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]))
  const data = $derived(cells.filter((c) => c.effect !== null))
  const lim = $derived(Math.max(1e-12, ...data.map((c) => Math.abs(c.effect!))))
  function downloadSelected() {
    download(`knockout-matrix-${meta.column}.csv`, new Blob([csvMarks(bundle) + toCsv(bundle.names.rows(cells.filter((c) => c.selected).map((c) => ({ tf: c.tf, mrna: c.mrna, metric: meta.column, effect: c.effect }))))], { type: 'text/csv' }))
  }
  $effect(() => {
    report.rows = cells.map((c) => ({ tf: c.tf, mrna: c.mrna, tf_order: c.tf_order, target_order: c.target_order, metric: meta.column, effect: c.effect, selected: c.selected }))
    report.notes = [
      `${SIGN_NOTE} Δpeak = max baseline − max knockout; peak effect = max |baseline − knockout| (≥ 0). Grid from knockout_effects: the 80 largest and 80 smallest effects, up to 60 TFs × 120 targets ordered by Σ|effect|; “selected” cells are those kept (CSV button). Empty cell: the TF does not regulate the target (or the effect is null). Click a cell to select the target and the TF.`,
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <label>Effect <select bind:value={metric}>{#each KO_METRICS as m (m.key)}<option value={m.key}>{m.label} ({m.column})</option>{/each}</select></label>
  <button data-export-skip onclick={downloadSelected}>Download the selected cells (CSV)</button>
  <Plot height={Math.min(900, 26 * tfs.length + 120)} x={{ type: 'band', label: 'Target mRNA', domain: targets, tickRotate: targets.length > 8 ? -45 : 0 }} y={{ type: 'band', label: 'TF', domain: topDown(tfs) }} marginBottom={targets.length > 8 ? 90 : 40} color={{ type: 'diverging', scheme: 'rdbu', domain: [-lim, lim], pivot: 0, legend: true, label: meta.label }}>
    <Cell {data} x="mrna" y="tf" fill="effect" inset={0.5} onclick={(_e: Event, d: any) => {
      app.setCtx('target', d.mrna)
      app.setCtx('tf', d.tf)
    }} />
  </Plot>
{/if}
