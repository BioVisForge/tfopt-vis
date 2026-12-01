<script lang="ts">
  /**
   * Residual against tolerance on a log axis, one row per item, failed first (audit B17, B18). Shared by the
   * constraint, KKT and reconstruction panels. Zeros cannot sit on a log axis: they are drawn at tolerance × 1e-3 and
   * listed as 0 in the data. Each row's tolerance is a × on its own row, since tolerances differ between conditions.
   * Ported from kinopt-vis panels/diag/Tolerance.svelte (see NOTICE).
   */
  import { Plot, Dot, getExportMode } from '../../plot'
  import type { TolRow } from './tolerance'
  import { expTick } from '../common'

  let { rows, height = 0 }: { rows: TolRow[]; height?: number } = $props()
  const groups = $derived([...new Set(rows.map((r) => r.group))])
  // exports stack the groups: two plots side by side do not fit a journal column with their labels
  const cols = getExportMode() ? 1 : 2
  const drawn = $derived(
    rows.map((r) => ({ ...r, x: r.residual > 0 ? r.residual : r.tolerance * 1e-3, status: r.passed ? 'passed' : 'failed', zero: r.residual === 0 })),
  )
</script>

<div class="grid" style={`grid-template-columns: repeat(${Math.min(groups.length, cols)}, minmax(0, 1fr))`}>
  {#each groups as g (g)}
    {@const d = drawn.filter((r) => r.group === g).sort((a, b) => Number(a.passed) - Number(b.passed) || b.x - a.x)}
    <Plot title={g} height={height || Math.max(110, 26 * d.length + 60)} grid x={{ type: 'log', label: 'residual (log); × = tolerance', tickFormat: expTick }} y={{ type: 'band', label: '', domain: d.map((r) => r.label) }} color={{ scheme: { 'passed': '#009E73', 'failed': '#D55E00' }, legend: true }}>
      <Dot data={d} x="tolerance" y="label" r={6} symbol="times" stroke="var(--tov-ink-2)" strokeWidth={1.5} />
      <Dot data={d} x="x" y="label" r={5} fill="status" symbol={(r: any) => (r.zero ? 'circle' : 'square')} />
    </Plot>
  {/each}
</div>
<style>.grid { display: grid; gap: 8px; }</style>
