<script lang="ts">
  /** Histogram (20 bins) of the overall share of each target's dominant TF (TFOpt figures.py; audit F15). Adapted from kinopt-vis ctl-fragility-dist (see NOTICE). */
  import { Plot, RectY } from '../../plot'
  import type { PanelProps } from '../types'
  import { histogram } from '../common'
  import { domRows, type DomRow } from './dominance'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let rows = $state.raw<DomRow[] | null>(null)
  $effect(() => {
    domRows(bundle).then((r) => (rows = r))
  })
  const vals = $derived((rows ?? []).filter((r) => r.share.overall !== null).map((r) => r.share.overall!))
  const bins = $derived(histogram(vals, 20))
  $effect(() => {
    report.rows = (rows ?? []).map((r) => ({ mrna: r.mrna, dominant_overall: r.tf.overall, dominant_overall_share: r.share.overall, n_regulators: r.n }))
    const single = (rows ?? []).filter((r) => r.n === 1).length
    const nulls = (rows ?? []).length - vals.length
    report.notes = [
      `Overall share of each target’s dominant TF (20 bins, counts, as TFOpt’s figure). Near 1: one TF drives the target; a target with a single TF always has share 1 (${single} of ${(rows ?? []).length}).${nulls ? ` ${nulls} target(s) without a share (incomplete) are not counted.` : ''}`,
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <Plot height={220} grid x={{ label: 'Share of the dominant TF (overall)' }} y={{ label: 'Targets' }}>
    <RectY data={bins} x1="x1" x2="x2" y1={0} y2="count" fill="#56B4E9" stroke="white" />
  </Plot>
{/if}
