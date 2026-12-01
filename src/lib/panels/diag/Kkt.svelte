<script lang="ts">
  /** KKT conditions of the selected start against their tolerances (audit B17). Ported from kinopt-vis panels/diag/Kkt.svelte (see NOTICE). */
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import Loading from '../Loading.svelte'
  import Tolerance from './Tolerance.svelte'
  import type { TolRow } from './tolerance'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('kkt_conditions').then((x) => (t = x))
  })
  const rows = $derived.by<(TolRow & { source: string | null })[]>(() => {
    if (!t) return []
    const C = str(t, 'condition'), R = num(t, 'residual'), T = num(t, 'tolerance'), P = bool(t, 'passed'), S = str(t, 'source')
    return Array.from({ length: t.rows }, (_, i) => ({ group: `KKT conditions, start ${bundle.meta.selectedStart ?? '?'}`, label: C[i]!, residual: R[i], tolerance: T[i], passed: P[i] === true, source: S[i] }))
  })
  $effect(() => {
    report.rows = rows.map((r) => ({ condition: r.label, residual: r.residual, tolerance: r.tolerance, passed: r.passed, source: r.source }))
    const src = [...new Set(rows.map((r) => r.source).filter(Boolean))].join(', ') || 'not recorded'
    report.notes = [`Stationarity, primal and dual feasibility and complementary slackness of the selected start, each against its own tolerance (×). Multipliers: ${src}. Per-start KKT is in Starts & identifiability.`]
  })
</script>

{#if !t}<Loading />{:else}<Tolerance {rows} />{/if}
