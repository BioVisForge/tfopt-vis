<script lang="ts">
  /**
   * Targets whose summed prediction goes negative before the transform (prediction_check; audit B19).
   * Adapted from kinopt-vis panels/diag/Negative.svelte (see NOTICE).
   */
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('prediction_check').then((x) => (t = x))
  })
  const rows = $derived.by(() => {
    if (!t) return []
    const M = str(t, 'mrna'), V = num(t, 'min_prediction'), N = num(t, 'negative_points'), G = bool(t, 'negative')
    return Array.from({ length: t.rows }, (_, i) => ({ target: M[i]!, min: Number.isFinite(V[i]) ? V[i] : null, points: N[i], negative: G[i] === true }))
  })
  const shown = $derived([...rows].filter((r) => r.min !== null).sort((a, b) => Number(b.negative) - Number(a.negative) || a.min! - b.min!).slice(0, 60))
  const transform = $derived(bundle.meta.modelVariant ?? String(bundle.meta.config.prediction_transform ?? 'unknown'))
  const HOW: Record<string, string> = {
    clip: 'with clip, Estimated shows a negative sum as 0, so these points look fitted at 0',
    none: 'with none, Estimated keeps the negative values (visible in Fit quality)',
    softplus: 'with softplus, Estimated maps a negative sum to log(1 + eˣ) > 0',
  }
  $effect(() => {
    report.rows = rows.map((r) => ({ target: r.target, min_prediction: r.min, negative_points: r.points, negative: r.negative }))
    const n = rows.filter((r) => r.negative).length
    const noVal = rows.filter((r) => r.min === null).length
    report.notes = [
      `${n} of ${rows.length} target(s) have a negative summed prediction Σ α·A (before the transform) at some time point; flagged first, then the lowest minimum. Bars right of 0 are fine.`,
      `Prediction transform of this run: ${transform}${HOW[transform] ? ` (${HOW[transform]})` : ''}.${noVal ? ` ${noVal} target(s) have no prediction (missing activity) and are not drawn.` : ''}`,
    ]
  })
</script>

{#if !t}<Loading />{:else}
  <Plot height={Math.max(140, 18 * shown.length + 50)} grid x={{ label: 'Smallest summed prediction (before the transform)' }} y={{ type: 'band', label: '', domain: shown.map((r) => r.target) }} color={{ scheme: { 'negative': '#D55E00', 'non-negative': '#0072B2' }, legend: true }}>
    <BarX data={shown} x="min" y="target" fill={(d: any) => (d.negative ? 'negative' : 'non-negative')} />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
{/if}
