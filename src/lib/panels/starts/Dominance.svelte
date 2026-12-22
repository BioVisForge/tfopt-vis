<script lang="ts">
  /** Do the starts agree on each target's dominant TF? Recomputed per start with the engine (audit B14). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, Cell, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import { startParams, startRows } from '../../derive/starts'
  import { dominanceAcrossStarts, type DominanceAgreement, type DominanceCell } from '../../derive/starts-dominance'
  import { loadResim } from '../../resim/load'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { okabeIto } from '../../ui/palette'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let onlyAccepted = $state(ps.get('onlyAccepted', true))
  $effect(() => ps.set('onlyAccepted', onlyAccepted))
  let result = $state.raw<{ cells: DominanceCell[]; agree: DominanceAgreement[] } | null>(null)
  let error = $state<string | null>(null)
  $effect(() => {
    const acc = onlyAccepted
    Promise.all([loadResim(bundle), startRows(bundle), startParams(bundle)])
      .then(([r, s, p]) => (result = dominanceAcrossStarts(r.input, p, s.filter((x) => !acc || x.accepted || x.selected))))
      .catch((e) => (error = String(e?.message ?? e)))
  })
  const label = (c: { start: number; selected: boolean }) => `start ${c.start}${c.selected ? ' (selected)' : ''}`
  const starts = $derived([...new Set((result?.cells ?? []).map(label))])
  const targets = $derived([...(result?.agree ?? [])].sort((a, b) => (a.agreement ?? 0) - (b.agreement ?? 0)).map((a) => a.mrna))
  const MAX_TFS = 7
  const tfs = $derived.by(() => {
    const n = new Map<string, number>()
    for (const c of result?.cells ?? []) if (c.tf) n.set(c.tf, (n.get(c.tf) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
  })
  const named = $derived(tfs.length > MAX_TFS ? tfs.slice(0, MAX_TFS - 1) : tfs)
  const OTHER = 'other TF'
  const NONE = 'no dominant TF'
  const scheme = $derived(Object.fromEntries([...named.map((k, i) => [bundle.names.label(k), okabeIto[i]]), ...(tfs.length > named.length ? [[OTHER, '#999999']] : []), ...((result?.cells ?? []).some((c) => !c.tf) ? [[NONE, '#ffffff']] : [])]))
  const cells = $derived((result?.cells ?? []).map((c) => ({ ...c, col: label(c), group: !c.tf ? NONE : named.includes(c.tf) ? bundle.names.label(c.tf) : OTHER })))
  const showShare = $derived(starts.length > 0 && starts.length <= 16)
  const ink = (hex: string) => {
    const v = parseInt(hex.slice(1), 16)
    const L = 0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)
    return L > 140 ? 'black' : 'white'
  }
  $effect(() => {
    report.rows = (result?.cells ?? []).map((c) => ({ mrna: c.mrna, start: c.start, selected: c.selected, dominant_overall: c.tf, dominant_overall_share: c.share }))
    const dis = (result?.agree ?? []).filter((a) => a.agreement !== null && a.agreement < 1)
    report.notes = [
      `Overall dominant TF (largest integrated |α_ji·A_i(t)|) of every target in every ${onlyAccepted ? 'accepted ' : ''}start, recomputed from that start’s α and β (multistart_parameters) with the TFOpt model; the selected start reproduces target_dominant_regulators (unit-tested). Colour = the dominant TF; a row of one colour means the starts agree. ${showShare ? 'The number in a cell is the TF’s share. ' : ''}Targets where the starts disagree come first: their dominant TF is not determined by the data. ${dis.length} of ${result?.agree.length ?? 0} targets disagree. Click a cell to select the target and the TF.${tfs.length > named.length ? ` ${tfs.length - named.length} less frequent TFs are grouped as “other” (named in the CSV).` : ''}`,
    ]
  })
</script>

{#if error}<p class="err">Could not recompute the starts: {error}</p>{:else if !result}<Loading />{:else}
  <label><input type="checkbox" bind:checked={onlyAccepted} /> accepted starts only (and the selected one)</label>
  <Plot height={Math.min(900, 26 * targets.length + 110)} x={{ type: 'band', label: '', domain: starts }} y={{ type: 'band', label: '', domain: topDown(targets) }} color={{ scheme, domain: Object.keys(scheme), legend: true, label: 'dominant TF' }}>
    <Cell data={cells} x="col" y="mrna" fill="group" stroke="#ffffff" inset={0.5} onclick={(_e: Event, d: any) => {
      app.setCtx('target', d.mrna)
      if (d.tf) app.setCtx('tf', d.tf)
    }} />
    {#if showShare}
      <Text data={cells.filter((c) => c.share !== null && ink(scheme[c.group] ?? '#ffffff') === 'black')} x="col" y="mrna" text={(d: any) => d.share.toFixed(2)} fill="black" fontSize={9} />
      <Text data={cells.filter((c) => c.share !== null && ink(scheme[c.group] ?? '#ffffff') === 'white')} x="col" y="mrna" text={(d: any) => d.share.toFixed(2)} fill="white" fontSize={9} />
    {/if}
  </Plot>
{/if}
<style>.err { color: var(--tov-ink-2); font-size: var(--tov-text-sm); }</style>
