<script lang="ts">
  /**
   * Distributions of α and of β, each on its own scale: ECDF with every value marked on a strip; α's 0 and 1 marked,
   * β's bounds marked, TF-level and site β separated (audit F7–F10). Adapted from kinopt-vis weights/Dist.
   */
  import { Plot, Line, Dot, RuleX } from '../../plot'
  import type { PanelProps } from '../types'
  import { alphaRows, betaRows, ecdf, type AlphaRow, type BetaRow } from '../../derive/weights-load'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let a = $state.raw<AlphaRow[] | null>(null)
  let b = $state.raw<BetaRow[] | null>(null)
  $effect(() => {
    Promise.all([alphaRows(bundle), betaRows(bundle)]).then(([x, y]) => {
      b = y
      a = x
    })
  })
  const GROUPS = ['TF-level β', 'site β'] as const
  const COL = { 'TF-level β': '#009E73', 'site β': '#56B4E9' } as const
  const av = $derived((a ?? []).map((r) => r.alpha).filter(Number.isFinite))
  const bg = $derived(GROUPS.map((g) => ({ g, v: (b ?? []).filter((r) => r.isTfLevel === (g === 'TF-level β')).map((r) => r.beta).filter(Number.isFinite) })))
  const bLines = $derived(bg.flatMap(({ g, v }) => ecdf(v).map((p) => ({ ...p, g }))))
  // strip below the ECDF: one tick per value, TF-level and sites on their own rows
  const bStrip = $derived(bg.flatMap(({ g, v }, i) => v.map((x) => ({ x, y: -0.06 - 0.06 * i, g }))))
  const bounds = $derived([...new Set((b ?? []).flatMap((r) => [r.lower, r.upper]).filter(Number.isFinite))])
  const bDomain = $derived.by(() => {
    const v = [...bg.flatMap((x) => x.v), ...bounds]
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]
  })
  $effect(() => {
    report.rows = [
      ...(a ?? []).map((r) => ({ family: 'alpha', group: 'α', name: `${r.mrna} ← ${r.tf}`, value: Number.isFinite(r.alpha) ? r.alpha : null })),
      ...(b ?? []).map((r) => ({ family: 'beta', group: r.isTfLevel ? 'TF-level' : 'site', name: `${r.tf} ${r.label}`, value: Number.isFinite(r.beta) ? r.beta : null })),
    ]
    const n0 = av.filter((x) => x <= 1e-8).length, n1 = av.filter((x) => x >= 1 - 1e-8).length
    report.notes = [
      `α lives in [0, 1] (dashed: 0 and 1; ${n0} at 0, ${n1} at 1 within 1e-8) and β in [${bounds.join(', ')}] (red dashed), so each has its own axis. ECDF: share of values ≤ x; ticks below: every value. β: TF-level terms and sites separately (${bg[0].v.length} and ${bg[1].v.length} values).`,
    ]
  })
</script>

{#if !a || !b}<Loading />{:else}
  <div class="two">
    <Plot height={240} grid x={{ label: 'α', domain: [0, 1] }} y={{ label: 'Share ≤ α', domain: [-0.1, 1] }}>
      <RuleX data={[0, 1]} stroke="var(--tov-ink-3)" strokeDasharray="4 3" />
      <Line data={ecdf(av)} x="x" y="p" stroke="#0072B2" strokeWidth={1.8} />
      <Dot data={av.map((x) => ({ x }))} x="x" y={-0.05} symbol="line" r={6} stroke="#0072B2" />
    </Plot>
    <Plot height={240} grid x={{ label: 'β', domain: bDomain }} y={{ label: 'Share ≤ β', domain: [-0.16, 1] }} color={{ scheme: COL, legend: true }}>
      <RuleX data={bounds} stroke="#d62728" strokeDasharray="4 3" />
      <Line data={bLines} x="x" y="p" z="g" stroke="g" strokeWidth={1.8} />
      <Dot data={bStrip} x="x" y="y" symbol="line" r={6} stroke="g" />
    </Plot>
  </div>
{/if}
<style>.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }</style>
