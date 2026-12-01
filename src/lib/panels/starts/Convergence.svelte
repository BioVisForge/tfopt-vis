<script lang="ts">
  /** Per start: gap to the best objective, constraint violation, run time, ‖θ‖₂, iterations (convergence; audit D3, B11). Adapted from kinopt-vis (see NOTICE). */
  import { Plot, Dot } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num } from '../../transforms/table'
  import { fineTick } from '../common'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('convergence').then((x) => (t = x))
  })
  const rows = $derived.by(() => {
    if (!t) return []
    const S = num(t, 'start'), R = num(t, 'rank'), D = num(t, 'delta_from_best'), C = num(t, 'constr_violation'), RT = num(t, 'runtime_s'), N = num(t, 'param_l2_norm'), IT = num(t, 'nit'), SU = bool(t, 'success')
    const v = (x: number) => (Number.isFinite(x) ? x : null)
    return Array.from({ length: t.rows }, (_, i) => ({ start: S[i], rank: R[i], delta: v(D[i]), violation: v(C[i]), runtime: v(RT[i]), norm: v(N[i]), nit: v(IT[i]), status: SU[i] === true ? 'converged' : 'not converged' }))
  })
  const METRICS = [['delta', 'Δ objective from the best'], ['violation', 'Constraint violation'], ['runtime', 'Run time (s)'], ['norm', '‖θ‖₂'], ['nit', 'Iterations (nit)']] as const
  $effect(() => {
    report.rows = rows.map((r) => ({ start: r.start, rank: r.rank, delta_from_best: r.delta, constr_violation: r.violation, runtime_s: r.runtime, param_l2_norm: r.norm, nit: r.nit, success: r.status === 'converged' }))
    report.notes = ['Each dot is one start, by rank (1 = best objective), coloured by the optimiser’s success flag. The bundle has no per-iteration history, so convergence is shown per start (as the TFOpt GUI’s convergence table).']
  })
</script>

{#if !t}<Loading />{:else}
  <div class="grid">
    {#each METRICS as [k, label] (k)}
      <Plot title={label} height={170} grid inset={8} x={{ label: 'Rank' }} y={{ label: '', tickFormat: fineTick(rows.map((r) => r[k] ?? NaN)) }} color={{ scheme: { converged: '#009E73', 'not converged': '#D55E00' }, legend: k === 'delta' }}>
        <Dot data={rows.filter((r) => r[k] !== null)} x="rank" y={k} fill="status" r={4} />
      </Plot>
    {/each}
  </div>
{/if}
<style>.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }</style>
