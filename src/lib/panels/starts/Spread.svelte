<script lang="ts">
  /** Spread of each α and β over the near-best accepted starts: which weights are determined (audit B12). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, Dot, RuleY, CustomMark } from '../../plot'
  import type { PanelProps } from '../types'
  import { startParams, startRows, type StartParam, type StartRow } from '../../derive/starts'
  import { nearBest, paramSpread, NEAR_TOLERANCES } from '../../derive/starts-near'
  import { fmt } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let data = $state.raw<{ s: StartRow[]; p: StartParam[] } | null>(null)
  let rel = $state(ps.get('rel', 1e-3))
  let top = $state(ps.get('top', 60))
  $effect(() => ps.set('rel', rel))
  $effect(() => ps.set('top', top))
  $effect(() => {
    Promise.all([startRows(bundle), startParams(bundle)]).then(([s, p]) => (data = { s, p }))
  })
  const near = $derived(nearBest(data?.s ?? [], rel))
  const selStart = $derived((data?.s ?? []).find((r) => r.selected)?.start ?? null)
  const params = $derived(paramSpread(data?.p ?? [], near.starts, selStart))
  const shown = $derived(params.slice(0, top))
  const points = $derived(shown.flatMap((p) => p.values.map((v) => ({ label: p.label, value: v, mrna: p.mrna, tf: p.tf }))))
  const pick = (_e: Event, d: any) => {
    if (d.mrna) app.setCtx('target', d.mrna)
    app.setCtx('tf', d.tf)
  }
  $effect(() => {
    report.rows = params.map((p) => ({ parameter: p.label, starts: p.values.length, min: p.min, max: p.max, spread: p.spread, selected_start_value: p.selected }))
    const free = params.filter((p) => (p.spread ?? 0) > 1e-3).length
    report.notes = [
      `Near-best starts: accepted starts with objective ≤ best + δ·|best|, δ = ${rel} (${near.starts.size} of ${data?.s.length ?? 0}). A wide range means the data do not determine that weight (other values fit as well); a point means it is determined. ${free} of ${params.length} weights vary by more than 1e-3. Ringed: the selected start. Click a point to select its TF (and target for α).`,
      near.starts.size < 2 ? 'Fewer than two near-best starts: no spread can be measured; raise δ or run more starts.' : `Largest spread ${fmt(params[0]?.spread ?? NaN, 3)} (${params[0]?.label ?? '—'}).`,
    ]
  })
</script>

{#if !data}<Loading />{:else}
  <label>Near-best tolerance δ (relative) <select bind:value={rel}>{#each NEAR_TOLERANCES as v (v)}<option value={v}>{v}</option>{/each}</select></label>
  <label>Weights shown <input type="number" min="5" max="1000" bind:value={top} style="width:5em" /></label>
  <Plot height={Math.max(160, 18 * shown.length + 60)} grid x={{ label: 'Value in the near-best starts (grey: range)' }} y={{ type: 'band', label: '', domain: topDown(shown.map((p) => p.label)) }}>
    <RuleY data={shown.filter((p) => p.values.length)} y="label" x1="min" x2="max" stroke="#bbbbbb" strokeWidth={6} />
    <Dot data={points} x="value" y="label" r={3} fill="#0072B2" opacity={0.7} onclick={pick} />
    <CustomMark glyph="ring" data={shown.filter((p) => p.selected !== null)} x="selected" y="label">
      {#snippet mark({ record }: any)}<circle cx={record.x} cy={record.y} r="6" fill="none" stroke="#D55E00" stroke-width="2" />{/snippet}
    </CustomMark>
  </Plot>
{/if}
