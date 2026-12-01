<script lang="ts">
  /** Dominant TF per target and window and its share (target_dominant_regulators; audit F15). Adapted from kinopt-vis (see NOTICE). */
  import { Plot, Cell, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import { current } from '../common'
  import { domRows, DOM_WINDOWS, type DomRow } from './dominance'
  import { app } from '../../ui/state.svelte'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let rows = $state.raw<DomRow[] | null>(null)
  $effect(() => {
    domRows(bundle).then((r) => (rows = r))
  })
  const MAX = 120
  const cells = $derived((rows ?? []).flatMap((r) => DOM_WINDOWS.map((w) => ({ mrna: r.mrna, window: w, tf: r.tf[w], share: r.share[w] }))))
  const targets = $derived((rows ?? []).slice(0, MAX).map((r) => r.mrna))
  const sel = $derived(current(targets, app.ctx.target))
  const shown = $derived(cells.filter((c) => targets.includes(c.mrna)))
  $effect(() => {
    report.rows = cells
    const inc = (rows ?? []).filter((r) => !r.complete).map((r) => r.mrna)
    report.notes = [
      `Share of the dominant TF in the integrated |contribution|: AUC(|α_ji·A_i|) of the largest TF over the sum over the target’s TFs, for the whole time course and the early (first 3 RNA times), middle and late (last 3) windows. Cell label: the dominant TF; the selected target is outlined. Click a cell to select its target.${(rows?.length ?? 0) > MAX ? ` The first ${MAX} of ${rows!.length} targets are drawn (all are in the data).` : ''}`,
      ...(inc.length ? [`No dominant TF (incomplete target, empty cells): ${inc.join(', ')}.`] : []),
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <Plot height={Math.min(900, 24 * targets.length + 100)} x={{ type: 'band', label: 'Window', domain: [...DOM_WINDOWS] }} y={{ type: 'band', label: '', domain: topDown(targets) }} color={{ type: 'linear', scheme: 'viridis', domain: [0, 1], legend: true, label: 'share of the dominant TF' }}>
    <Cell data={shown.filter((c) => c.share !== null)} x="window" y="mrna" fill="share" inset={0.5} onclick={(_e: Event, d: any) => app.setCtx('target', d.mrna)} />
    <Cell data={shown.filter((c) => c.mrna === sel)} x="window" y="mrna" fill="transparent" stroke="#D55E00" strokeWidth={2} inset={1} />
    <Text data={shown.filter((c) => c.tf && (c.share ?? 0) > 0.6)} x="window" y="mrna" text="tf" fill="black" fontSize={10} />
    <Text data={shown.filter((c) => c.tf && !((c.share ?? 0) > 0.6))} x="window" y="mrna" text="tf" fill="white" fontSize={10} />
  </Plot>
{/if}
