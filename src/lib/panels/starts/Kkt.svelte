<script lang="ts">
  /**
   * The four KKT residuals of every start (convergence) against their tolerances (audit B15). Adapted from kinopt-vis
   * ms-kkt and its residual-vs-tolerance plot (diag/Tolerance.svelte, see NOTICE): TFOpt records all four per start.
   */
  import { Plot, Dot, getExportMode } from '../../plot'
  import type { PanelProps } from '../types'
  import { startRows, type StartRow } from '../../derive/starts'
  import { num, str } from '../../transforms/table'
  import { expTick } from '../common'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let data = $state.raw<{ rows: StartRow[]; tol: Map<string, number> } | null>(null)
  $effect(() => {
    const b = bundle
    const tol = b.hasTable('kkt_conditions', ['condition', 'tolerance'])
      ? b.table('kkt_conditions').then((t) => {
          const C = str(t, 'condition'), T = num(t, 'tolerance')
          return new Map(Array.from({ length: t.rows }, (_, i) => [C[i] ?? '', T[i]] as [string, number]).filter(([, v]) => Number.isFinite(v)))
        })
      : Promise.resolve(new Map<string, number>())
    Promise.all([startRows(b), tol]).then(([rows, tol]) => (data = { rows, tol }))
  })
  const CONDS = [
    ['stationarity', 'kktStationarity'],
    ['primal feasibility', 'kktPrimal'],
    ['dual feasibility', 'kktDual'],
    ['complementary slackness', 'kktComplementarity'],
  ] as const
  const cols = getExportMode() ? 1 : 2
  const items = $derived(
    (data?.rows ?? []).flatMap((r) =>
      CONDS.flatMap(([cond, key]) => {
        const v = r[key]
        if (v === null) return []
        const tolerance = data!.tol.get(cond) ?? null
        const res = Math.abs(v)
        const passed = tolerance !== null ? res <= tolerance : r.kktPassed
        // zeros cannot sit on a log axis: drawn at tolerance × 1e-3 (or 1e-20), listed as 0 in the data
        const floor = tolerance !== null ? tolerance * 1e-3 : 1e-20
        return [{ group: cond, label: `start ${r.start}${r.selected ? ' (selected)' : ''}`, start: r.start, residual: v, x: res > 0 ? res : floor, zero: res === 0, tolerance, status: passed === null ? 'unknown' : passed ? 'passed' : 'failed', kktPassed: r.kktPassed }]
      }),
    ),
  )
  $effect(() => {
    report.rows = items.map((r) => ({ condition: r.group, start: r.start, residual: r.residual, tolerance: r.tolerance, status: r.status, kkt_passed: r.kktPassed }))
    const known = CONDS.filter(([c]) => data?.tol.has(c)).map(([c]) => `${c} ${data!.tol.get(c)}`)
    const failed = (data?.rows ?? []).filter((r) => r.kktPassed === false).map((r) => r.start)
    report.notes = [
      `Per start, the four KKT residuals TFOpt records (convergence.kkt_*): stationarity, primal feasibility, dual feasibility and complementary slackness, |residual| on a log axis; × = tolerance. ${known.length ? `Tolerances from kkt_conditions (the selected start’s check): ${known.join(', ')}.` : 'No kkt_conditions table: tolerances unknown, the colour follows kkt_passed.'} Zeros are drawn at tolerance × 1e-3 (circles) and listed as 0.`,
      failed.length ? `kkt_passed is false for start(s) ${failed.join(', ')}.` : 'kkt_passed is true for every start.',
    ]
  })
</script>

{#if !data}<Loading />{:else}
  <div class="grid" style={`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`}>
    {#each CONDS as [g] (g)}
      {@const d = items.filter((r) => r.group === g).sort((a, b) => Number(a.status === 'passed') - Number(b.status === 'passed') || a.start - b.start)}
      <Plot title={g} height={Math.max(110, 24 * d.length + 60)} grid x={{ type: 'log', label: '|residual| (log); × = tolerance', tickFormat: expTick }} y={{ type: 'band', label: '', domain: topDown(d.map((r) => r.label)) }} color={{ scheme: { passed: '#009E73', failed: '#D55E00', unknown: '#999999' }, legend: true }}>
        <Dot data={d.filter((r) => r.tolerance !== null)} x="tolerance" y="label" r={6} symbol="times" stroke="var(--tov-ink-2)" strokeWidth={1.5} />
        <Dot data={d} x="x" y="label" r={5} fill="status" symbol={(r: any) => (r.zero ? 'circle' : 'square')} />
      </Plot>
    {/each}
  </div>
{/if}
<style>.grid { display: grid; gap: 8px; }</style>
