<script lang="ts">
  /** The largest positive and most negative knockout effects, "target ← TF" (audit B10). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { koRows, SIGN_NOTE, type Ko } from '../../derive/control-ko'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let rows = $state.raw<Ko[] | null>(null)
  let n = $state(ps.get('n', 20))
  $effect(() => ps.set('n', n))
  $effect(() => {
    koRows(bundle).then((r) => (rows = r))
  })
  const valid = $derived((rows ?? []).filter((r) => r.dAuc !== null).map((r) => ({ ...r, label: `${r.mrna} ← ${r.tf}` })))
  // each side shows only effects of its sign
  const pos = $derived([...valid].filter((r) => r.dAuc! > 0).sort((a, b) => b.dAuc! - a.dAuc!).slice(0, n))
  const neg = $derived([...valid].filter((r) => r.dAuc! < 0).sort((a, b) => a.dAuc! - b.dAuc!).slice(0, n))
  const pick = (_e: Event, d: any) => {
    app.setCtx('target', d.mrna)
    app.setCtx('tf', d.tf)
  }
  $effect(() => {
    report.rows = [...pos.map((r) => ({ direction: 'raises', mrna: r.mrna, tf: r.tf, delta_auc: r.dAuc })), ...neg.map((r) => ({ direction: 'lowers', mrna: r.mrna, tf: r.tf, delta_auc: r.dAuc }))]
    report.notes = [`${SIGN_NOTE} Up to ${n} edges with the largest ΔAUC > 0 and ${n} with the most negative ΔAUC < 0; label “target ← TF”. A side never shows an effect of the other sign${neg.length ? '' : ' (this run has no negative effect)'}. Click a bar to select the target and the TF.`]
  })
</script>

{#if !rows}<Loading />{:else}
  <label>Edges per side <input type="number" min="5" max="200" bind:value={n} style="width:5em" /></label>
  <div class="two">
    <Plot title="Largest positive ΔAUC (the TF raises the target)" height={Math.max(120, 20 * pos.length + 60)} grid x={{ label: 'ΔAUC' }} y={{ type: 'band', label: '', domain: topDown(pos.map((r) => r.label)) }}>
      <BarX data={pos} x="dAuc" y="label" fill="#249269" onclick={pick} />
      <RuleX data={[0]} stroke="var(--tov-ink)" />
    </Plot>
    <Plot title="Most negative ΔAUC (the TF lowers the target)" height={Math.max(120, 20 * neg.length + 60)} grid x={{ label: 'ΔAUC' }} y={{ type: 'band', label: '', domain: topDown(neg.map((r) => r.label)) }}>
      <BarX data={neg} x="dAuc" y="label" fill="#c23c4b" onclick={pick} />
      <RuleX data={[0]} stroke="var(--tov-ink)" />
    </Plot>
  </div>
{/if}
<style>.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }</style>
