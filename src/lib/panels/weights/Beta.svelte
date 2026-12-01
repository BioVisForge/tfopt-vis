<script lang="ts">
  /**
   * Signed β per TF component within its [lower, upper] bounds, at-bound components flagged (beta_bound_pressure), the
   * TF-level row labelled by its source (audit F2). Adapted from kinopt-vis weights/Beta.
   */
  import { untrack } from 'svelte'
  import { Plot, Dot, RuleY, RuleX, BarX } from '../../plot'
  import type { PanelProps } from '../types'
  import { betaRows, betaStatus, pressureKey, pressureRowsOf, type BetaRow, type Pressure } from '../../derive/weights-load'
  import { current } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let rows = $state.raw<BetaRow[] | null>(null)
  let pressure = $state.raw<Pressure[] | null>(null)
  let scope = $state(ps.get<'all' | 'tf'>('scope', 'all'))
  $effect(() => ps.set('scope', scope))
  $effect(() => {
    const b = bundle
    Promise.all([betaRows(b), b.hasTable('beta_bound_pressure') ? b.table('beta_bound_pressure').then(pressureRowsOf) : Promise.resolve(null)]).then(([r, p]) => {
      pressure = p
      rows = r
    })
  })
  const flags = $derived(new Map((pressure ?? []).map((p) => [pressureKey(p.tf, p.psite), { atBound: p.atBound, outside: p.outside }])))
  const tfs = $derived([...new Set((rows ?? []).map((r) => r.tf))])
  const k = $derived(current(tfs, app.ctx.tf))
  const all = $derived((rows ?? []).map((r) => ({ ...r, key: `${r.tf} · ${r.label}`, status: betaStatus(r, flags.get(pressureKey(r.tf, r.component))) })))
  const data = $derived(all.filter((r) => scope === 'all' || r.tf === k))
  // share of Σ|β| carried by the TF-level term (vs the sites)
  const shares = $derived.by(() => {
    const by = new Map<string, { lvl: number; all: number }>()
    for (const r of rows ?? []) {
      if (!Number.isFinite(r.beta)) continue
      const s = by.get(r.tf) ?? by.set(r.tf, { lvl: 0, all: 0 }).get(r.tf)!
      s.all += Math.abs(r.beta)
      if (r.isTfLevel) s.lvl += Math.abs(r.beta)
    }
    return [...by.entries()]
      .filter(([tf]) => scope === 'all' || tf === k)
      .flatMap(([tf, s]) => (s.all ? [{ tf, part: 'TF-level term', share: s.lvl / s.all }, { tf, part: 'sites', share: 1 - s.lvl / s.all }] : []))
  })
  $effect(() => {
    report.rows = all.map((r) => ({ tf: r.tf, component: r.component, label: r.label, source: r.source, beta: Number.isFinite(r.beta) ? r.beta : null, lower: r.lower, upper: r.upper, status: r.status }))
    const neg = all.filter((r) => r.beta < 0).length
    const at = all.filter((r) => r.status === 'at a bound' || r.status === 'outside bounds').map((r) => r.key)
    report.notes = [
      `β per component with its bounds (grey rule); Σβ = 1 per TF. The TF-level row (■) is labelled by its series (regulator_weights.source: protein row or mRNA fallback); sites ●. ${neg} negative β (a component that lowers the activity). Right: share of Σ|β| on the TF-level term vs the sites.`,
      at.length ? `At or outside a bound${pressure ? ' (beta_bound_pressure)' : ''}: ${at.join(', ')}.` : `No β at a bound${pressure ? ' (beta_bound_pressure)' : ''}.`,
    ]
  })
</script>

{#if !rows}<Loading />{:else}
  <label>Show <select bind:value={scope}><option value="all">all TFs</option><option value="tf">the selected TF</option></select></label>
  <div class="two">
    <Plot height={Math.max(140, 22 * data.length + 70)} grid x={{ label: 'β (grey: [lower, upper])' }} y={{ type: 'band', label: '', domain: data.map((r) => r.key) }} color={{ scheme: { positive: '#0072B2', negative: '#E69F00', 'at a bound': '#D55E00', 'outside bounds': '#CC79A7', missing: '#999999' }, legend: true }}>
      <RuleY data={data} y="key" x1="lower" x2="upper" stroke="#cccccc" strokeWidth={3} />
      <RuleX data={[0]} stroke="var(--tov-ink-2)" />
      <Dot data={data.filter((r) => Number.isFinite(r.beta))} x="beta" y="key" fill="status" r={5} symbol={(r: any) => (r.isTfLevel ? 'square' : 'circle')} />
    </Plot>
    <Plot height={Math.max(140, 24 * (shares.length / 2) + 70)} grid x={{ label: 'Share of Σ|β|', domain: [0, 1] }} y={{ type: 'band', label: '', domain: [...new Set(shares.map((s) => s.tf))] }} color={{ scheme: { 'TF-level term': '#009E73', sites: '#56B4E9' }, legend: true }}>
      <BarX data={shares} x="share" y="tf" fill="part" />
    </Plot>
  </div>
{/if}
<style>.two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 8px; }</style>
