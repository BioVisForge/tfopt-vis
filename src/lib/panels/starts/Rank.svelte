<script lang="ts">
  /** Objective by rank across starts, coloured by status or run time; the selected start ringed (audit P3, B11). Adapted from kinopt-vis (see NOTICE). */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, Text, CustomMark } from '../../plot'
  import type { PanelProps } from '../types'
  import { startRows, type StartRow } from '../../derive/starts'
  import { num } from '../../transforms/table'
  import { fmt, fineTick } from '../common'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let data = $state.raw<{ rows: StartRow[]; runtime: Map<number, number> } | null>(null)
  let logy = $state(ps.get('logy', false))
  let colour = $state(ps.get<'status' | 'runtime'>('colour', 'status'))
  $effect(() => ps.set('logy', logy))
  $effect(() => ps.set('colour', colour))
  $effect(() => {
    const b = bundle
    const rt = b.hasTable('convergence', ['start', 'runtime_s'])
      ? b.table('convergence').then((t) => {
          const S = num(t, 'start'), R = num(t, 'runtime_s')
          return new Map(Array.from({ length: t.rows }, (_, i) => [S[i], R[i]] as [number, number]).filter(([, r]) => Number.isFinite(r)))
        })
      : Promise.resolve(new Map<number, number>())
    Promise.all([startRows(b), rt]).then(([rows, runtime]) => (data = { rows, runtime }))
  })
  const hasRuntime = $derived((data?.runtime.size ?? 0) > 0)
  const best = $derived(Math.min(...(data?.rows ?? []).filter((r) => r.objective !== null).map((r) => r.objective!)))
  const ranked = $derived(
    (data?.rows ?? [])
      .filter((r) => r.objective !== null)
      .sort((a, b) => a.objective! - b.objective!)
      .map((r, i) => ({ ...r, order: i + 1, gap: r.objective! - best, runtime: data?.runtime.get(r.start) ?? null })),
  )
  const yv = $derived(logy ? (d: any) => d.gap + 1e-12 : 'objective')
  const sel = $derived(ranked.filter((r) => r.selected))
  const byRuntime = $derived(colour === 'runtime' && hasRuntime)
  $effect(() => {
    report.rows = ranked.map((r) => ({ rank: r.order, start: r.start, seed: r.seed, objective: r.objective, gap_to_best: r.gap, status: r.status, success: r.success, residual: r.residual, kkt_passed: r.kktPassed, runtime_s: r.runtime, accepted: r.accepted, selected: r.selected }))
    const s = sel[0]
    const missing = (data?.rows.length ?? 0) - ranked.length
    report.notes = [
      `${ranked.length} starts sorted by final objective; accepted = converged, feasible and KKT passed (TFOpt’s acceptance), “converged, not accepted” = the optimiser succeeded but a check failed. Ringed: the selected start (written to the workbook)${s ? `, start ${s.start} at rank ${s.order}` : ''}.${s && !s.accepted ? ' The selected start is NOT accepted: no start was, so TFOpt kept the best feasible one.' : ''} ${byRuntime ? 'Colour: run time (s, one scale for every start).' : 'Colour: status.'} The spread of the weights is in “Spread of α and β”.`,
      `Best objective ${fmt(ranked[0]?.objective ?? NaN, 6)}; largest gap ${fmt(ranked.at(-1)?.gap ?? NaN, 3)}.${missing ? ` ${missing} start(s) without an objective are not drawn.` : ''}`,
    ]
  })
</script>

{#if !data}<Loading />{:else}
  <label><input type="checkbox" bind:checked={logy} /> log scale (objective − best + 1e-12)</label>
  <label>Colour <select bind:value={colour}><option value="status">status</option><option value="runtime" disabled={!hasRuntime}>run time</option></select></label>
  <Plot zoom height={260} grid inset={12} x={{ label: 'Rank' }} y={logy ? { type: 'log', label: 'Objective − best (+1e-12)' } : { label: 'Final objective', tickFormat: fineTick(ranked.map((r) => r.objective!)) }} color={byRuntime ? { scheme: 'viridis', legend: true, label: 'run time (s)' } : { scheme: { accepted: '#009E73', 'converged, not accepted': '#E69F00', 'not converged': '#D55E00' }, legend: true }}>
    <Line data={ranked} x="order" y={yv} stroke="#bbbbbb" />
    <Dot data={ranked} x="order" y={yv} fill={byRuntime ? 'runtime' : 'status'} r={5} />
    <CustomMark glyph="ring" data={sel} x="order" y={yv}>
      {#snippet mark({ record }: any)}<circle cx={record.x} cy={record.y} r="10" fill="none" stroke="var(--tov-ink)" stroke-width="2" />{/snippet}
    </CustomMark>
    <Text data={sel} x="order" y={yv} text={() => 'selected'} dy={-16} fontSize={10} />
  </Plot>
{/if}
