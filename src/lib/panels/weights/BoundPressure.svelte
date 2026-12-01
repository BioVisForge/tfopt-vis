<script lang="ts">
  /** β components at a bound per TF (beta_bound_pressure; audit F14, B8). Adapted from kinopt-vis weights/BoundPressure. */
  import { Plot, BarX } from '../../plot'
  import type { PanelProps } from '../types'
  import { betaRowsOf, pressureCounts, pressureRowsOf, type BetaRow, type Pressure } from '../../derive/weights-load'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let p = $state.raw<Pressure[] | null>(null)
  let betas = $state.raw<BetaRow[]>([])
  $effect(() => {
    const b = bundle
    Promise.all([b.table('beta_bound_pressure'), b.hasTable('regulator_weights') ? b.table('regulator_weights') : Promise.resolve(null)]).then(([t, rw]) => {
      betas = rw ? betaRowsOf(rw) : []
      p = pressureRowsOf(t)
    })
  })
  const counts = $derived(pressureCounts(p ?? [], betas))
  const stacked = $derived(
    counts.flatMap((r) => [
      { tf: r.tf, part: 'at lower bound', n: r.lower },
      { tf: r.tf, part: 'at upper bound', n: r.upper },
      { tf: r.tf, part: 'outside bounds', n: r.outside },
      { tf: r.tf, part: 'inside', n: r.inside },
    ]).filter((s) => s.n > 0),
  )
  $effect(() => {
    report.rows = counts.map((r) => ({ tf: r.tf, n_components: r.n, at_lower: r.lower, at_upper: r.upper, outside_bounds: r.outside, inside: r.inside, frac_at_bound: r.frac }))
    const nAt = counts.reduce((s, c) => s + c.lower + c.upper + c.outside, 0)
    report.notes = [
      `β components of each TF (TF-level term and sites) at the lower bound, at the upper bound, outside the bounds or inside, most constrained TF first (beta_bound_pressure; the bound side from β vs regulator_weights’ bounds). ${nAt} of ${p?.length ?? 0} components at or outside a bound. Many components at a bound suggest the bounds, not the data, shape the activity.`,
    ]
  })
</script>

{#if !p}<Loading />{:else}
  <Plot height={Math.max(140, 22 * counts.length + 70)} grid x={{ label: 'β components' }} y={{ type: 'band', label: '', domain: counts.map((r) => r.tf) }} color={{ scheme: { 'at lower bound': '#D55E00', 'at upper bound': '#E69F00', 'outside bounds': '#CC79A7', inside: '#56B4E9' }, legend: true }}>
    <BarX data={stacked} x="n" y="tf" fill="part" />
  </Plot>
{/if}
