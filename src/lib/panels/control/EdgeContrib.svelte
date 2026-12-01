<script lang="ts">
  /** Integrated contributions of each TF to the selected target, overall and per window (edge_contributions; audit B9). Adapted from kinopt-vis ctl-edge-load (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, BarX, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import { current, fmt, targetsOf } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let t = $state.raw<Table | null>(null)
  let kind = $state(ps.get<'absolute' | 'signed'>('kind', 'absolute'))
  $effect(() => ps.set('kind', kind))
  $effect(() => {
    bundle.table('edge_contributions').then((x) => (t = x))
  })
  const WINDOWS = ['early', 'middle', 'late'] as const
  const METRICS = [['signed_auc', 'signed'], ['absolute_auc', 'absolute'], ['activating_auc', 'activating'], ['suppressing_auc', 'suppressing']] as const
  const targets = $derived(t ? targetsOf(t) : [])
  const target = $derived(current(targets, app.ctx.target))
  const rows = $derived.by(() => {
    if (!t) return []
    const tab = t
    const M = str(tab, 'mrna'), T = str(tab, 'tf'), A = num(tab, 'alpha'), C = bool(tab, 'complete')
    const col = (c: string) => num(tab, c)
    const cols = Object.fromEntries([...METRICS.map(([c]) => c), ...WINDOWS.flatMap((w) => [`absolute_auc_${w}`, `signed_auc_${w}`])].map((c) => [c, col(c)]))
    const out: Record<string, unknown>[] = []
    for (let i = 0; i < tab.rows; i++)
      if (M[i] === target) {
        const r: Record<string, unknown> = { mrna: M[i], tf: T[i], alpha: A[i], complete: C[i] }
        for (const [c, v] of Object.entries(cols)) r[c] = Number.isFinite(v[i]) ? v[i] : null
        out.push(r)
      }
    return out
  })
  const tfs = $derived(rows.map((r) => r.tf as string))
  const overall = $derived(rows.flatMap((r) => METRICS.filter(([c]) => r[c] !== null).map(([c, label]) => ({ tf: r.tf as string, metric: label, value: r[c] as number, y: `${r.tf} · ${label}` }))))
  const perWindow = $derived(rows.flatMap((r) => WINDOWS.filter((w) => r[`${kind}_auc_${w}`] !== null).map((w) => ({ tf: r.tf as string, window: w, value: r[`${kind}_auc_${w}`] as number, y: `${r.tf} · ${w}` }))))
  const sel = (tf: string) => app.setCtx('tf', tf)
  $effect(() => {
    report.rows = rows
    const inc = rows.filter((r) => r.complete === false).map((r) => r.tf)
    report.notes = [
      `Target ${target || '—'}: AUC (trapezoid over minutes) of each TF’s contribution c(t) = α·A(t): signed, absolute (|c|), activating (max(c, 0)) and suppressing (min(c, 0)); below, per window (early = first 3 RNA times, late = last 3, middle = the rest), ${kind}. α: ${rows.map((r) => `${r.tf} ${fmt(r.alpha as number, 3)}`).join(', ') || '—'}. Click a bar to select its TF.`,
      ...(inc.length ? [`Incomplete (no activity, values null): ${inc.join(', ')}.`] : []),
    ]
  })
</script>

{#if !t}<Loading />{:else}
  <label>Windows <select bind:value={kind}><option value="absolute">absolute AUC</option><option value="signed">signed AUC</option></select></label>
  <Plot title="Whole time course" height={Math.max(140, 18 * overall.length + 60)} grid x={{ label: 'AUC of α·A(t)' }} y={{ type: 'band', label: '', domain: topDown(tfs.flatMap((tf) => METRICS.map(([, l]) => `${tf} · ${l}`))) }} color={{ scheme: { signed: '#0072B2', absolute: '#56B4E9', activating: '#249269', suppressing: '#c23c4b' }, legend: true }}>
    <BarX data={overall} x="value" y="y" fill="metric" onclick={(_e: Event, d: any) => sel(d.tf)} />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
  <Plot title={`Per window (${kind} AUC)`} height={Math.max(120, 18 * perWindow.length + 60)} grid x={{ label: `${kind} AUC` }} y={{ type: 'band', label: '', domain: topDown(tfs.flatMap((tf) => WINDOWS.map((w) => `${tf} · ${w}`))) }} color={{ scheme: { early: '#E69F00', middle: '#009E73', late: '#0072B2' }, legend: true }}>
    <BarX data={perWindow} x="value" y="y" fill="window" onclick={(_e: Event, d: any) => sel(d.tf)} />
    <RuleX data={[0]} stroke="var(--tov-ink)" />
  </Plot>
{/if}
