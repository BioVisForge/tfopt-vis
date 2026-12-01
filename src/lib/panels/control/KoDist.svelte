<script lang="ts">
  /** Distribution of knockout effects ΔAUC (TFOpt figures.py, 25 bins; audit F17, B10). Adapted from kinopt-vis (see NOTICE). */
  import { Plot, RectY, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { histogram } from '../common'
  import { koRows, SIGN_NOTE, type Ko } from '../../derive/control-ko'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let rows = $state.raw<Ko[] | null>(null)
  $effect(() => {
    koRows(bundle).then((r) => (rows = r))
  })
  const vals = $derived((rows ?? []).filter((r) => r.dAuc !== null).map((r) => r.dAuc!))
  const bins = $derived(histogram(vals, 25))
  $effect(() => {
    report.rows = (rows ?? []).map((r) => ({ mrna: r.mrna, tf: r.tf, delta_auc: r.dAuc }))
    const nulls = (rows ?? []).length - vals.length
    report.notes = [`${SIGN_NOTE} 25 bins, counts, rule at 0: ${vals.filter((x) => x > 0).length} edges raise their target, ${vals.filter((x) => x < 0).length} lower it.${nulls ? ` ${nulls} null effect(s) (incomplete targets) not counted.` : ''}`]
  })
</script>

{#if !rows}<Loading />{:else}
  <Plot height={220} grid x={{ label: '← lowers the target · ΔAUC · raises the target →' }} y={{ label: 'Edges (target, TF)' }}>
    <RectY data={bins} x1="x1" x2="x2" y1={0} y2="count" fill="#56B4E9" stroke="white" />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
{/if}
