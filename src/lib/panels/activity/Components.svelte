<script lang="ts">
  /**
   * Components of the selected TF (protein_phosphosite_components; audit B7): β, signed or absolute AUC of β·series,
   * has_signal, required_missing, source. Adapted from kinopt-vis activity/SiteDetail.
   */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import { current, fmt } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let t = $state.raw<Table | null>(null)
  let auc = $state(ps.get<'signed_auc' | 'absolute_auc'>('auc', 'signed_auc'))
  $effect(() => ps.set('auc', auc))
  $effect(() => {
    bundle.table('protein_phosphosite_components').then((x) => (t = x))
  })
  const v = (x: number) => (Number.isFinite(x) ? x : null)
  const all = $derived.by(() => {
    if (!t) return []
    const T = str(t, 'tf'), P = str(t, 'psite'), C = str(t, 'component'), B = num(t, 'beta'), H = bool(t, 'has_signal'), R = bool(t, 'required_missing'), S = str(t, 'source'), SA = num(t, 'signed_auc'), AA = num(t, 'absolute_auc')
    return Array.from({ length: t.rows }, (_, i) => ({
      tf: T[i]!, psite: P[i], component: C[i], beta: v(B[i]), has_signal: H[i], required_missing: R[i], source: S[i], signed_auc: v(SA[i]), absolute_auc: v(AA[i]),
      label: P[i] === null ? `TF-level (${S[i] ?? 'no source'})` : `site ${P[i]}`,
    }))
  })
  const tfs = $derived([...new Set(all.map((r) => r.tf))].sort())
  const k = $derived(current(tfs, app.ctx.tf))
  const rows = $derived(
    all.filter((r) => r.tf === k).map((r) => ({ ...r, status: r.required_missing ? 'required, no series' : r.has_signal === false ? 'no series (β = 0)' : (r.beta ?? 0) < 0 ? 'β < 0' : 'β ≥ 0', lbl: `β ${r.beta === null ? '—' : fmt(r.beta, 3)}` })),
  )
  // room on the right for the β labels
  const dom = $derived.by(() => {
    const xs = rows.map((r) => r[auc]).filter((x): x is number => x !== null)
    const lo = Math.min(0, ...xs), hi = Math.max(0, ...xs)
    return [lo, hi + 0.3 * Math.max(hi - lo, 1e-12)]
  })
  $effect(() => {
    report.rows = all.filter((r) => r.tf === k).map((r) => ({ tf: r.tf, psite: r.psite, component: r.component, beta: r.beta, has_signal: r.has_signal, required_missing: r.required_missing, source: r.source, signed_auc: r.signed_auc, absolute_auc: r.absolute_auc }))
    const miss = rows.filter((r) => r[auc] === null).map((r) => r.label)
    report.notes = [
      `Components of ${k}: the ${auc === 'signed_auc' ? 'signed' : 'absolute'} AUC (trapezoid over minutes) of each term β·series, labelled with β; the TF-level row is labelled with its series source. Choose the TF in the context bar.`,
      ...(miss.length ? [`No AUC (no series): ${miss.join(', ')}.`] : []),
    ]
  })
</script>

{#if !t}<Loading />{:else}
  <label>AUC <select bind:value={auc}><option value="signed_auc">signed</option><option value="absolute_auc">absolute</option></select></label>
  <Plot height={Math.max(120, 30 * rows.length + 70)} grid x={{ domain: dom, label: `${auc === 'signed_auc' ? 'Signed' : 'Absolute'} AUC of β·series (min), ${k}` }} y={{ type: 'band', label: '', domain: rows.map((r) => r.label) }} color={{ scheme: { 'β ≥ 0': '#0072B2', 'β < 0': '#E69F00', 'no series (β = 0)': '#999999', 'required, no series': '#D55E00' }, legend: true }}>
    <BarX data={rows.filter((r) => r[auc] !== null)} x={auc} y="label" fill="status" />
    <RuleX data={[0]} stroke="var(--tov-ink-2)" />
    <Text data={rows} x={(r: any) => Math.max(0, r[auc] ?? 0)} y="label" text="lbl" dx={6} textAnchor="start" fontSize={10} />
  </Plot>
{/if}
