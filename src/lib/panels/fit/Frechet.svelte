<script lang="ts">
  /**
   * Discrete Fréchet distance between observed and estimated per target (curve_similarity; audit B3).
   * Adapted from kinopt-vis panels/fit/Frechet.svelte (see NOTICE).
   */
  import { Plot, BarX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import { current } from '../common'
  import { app } from '../../ui/state.svelte'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('curve_similarity').then((x) => (t = x))
  })
  const rows = $derived.by(() => {
    if (!t) return []
    const M = str(t, 'mrna'), V = bool(t, 'valid'), H = bool(t, 'has_missing_values'), F = num(t, 'frechet'), R = num(t, 'frechet_rank')
    return Array.from({ length: t.rows }, (_, i) => ({ target: M[i]!, valid: V[i] === true, missing: H[i] === true, frechet: Number.isFinite(F[i]) ? F[i] : null, rank: Number.isFinite(R[i]) ? R[i] : null }))
  })
  const key = $derived(current(rows.map((r) => r.target), app.ctx.target))
  const status = (r: { valid: boolean; missing: boolean; target: string }) => (r.target === key ? 'selected target' : !r.valid ? 'invalid' : r.missing ? 'has missing values' : 'valid')
  const shown = $derived(rows.filter((r) => r.frechet !== null).sort((a, b) => b.frechet! - a.frechet!).slice(0, 60).map((r) => ({ ...r, status: status(r) })))
  $effect(() => {
    report.rows = rows.map((r) => ({ target: r.target, valid: r.valid, has_missing_values: r.missing, frechet: r.frechet, frechet_rank: r.rank }))
    const invalid = rows.filter((r) => !r.valid).map((r) => r.target)
    const noVal = rows.filter((r) => r.frechet === null).length
    report.notes = [
      `Discrete Fréchet distance between each target’s observed and estimated curve on time normalised to [0, 1] (tfopt.fitanalysis.curves), largest first (up to 60 targets).`,
      invalid.length ? `Invalid (flagged, not comparable): ${invalid.join(', ')}.` : 'Every target is valid.',
      `${noVal ? `${noVal} target(s) have no distance. ` : ''}${rows.filter((r) => r.missing).length} target(s) had missing points (has_missing_values).`,
    ]
  })
</script>

{#if !t}<Loading />{:else}
  <Plot height={Math.max(140, 18 * shown.length + 50)} grid x={{ label: 'Fréchet distance (observed vs estimated)' }} y={{ type: 'band', label: '', domain: shown.map((r) => r.target) }} color={{ scheme: { 'valid': '#0072B2', 'has missing values': '#E69F00', 'invalid': '#999999', 'selected target': '#D55E00' }, legend: true }}>
    <BarX data={shown} x="frechet" y="target" fill="status" />
  </Plot>
{/if}
