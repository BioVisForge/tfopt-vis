<script lang="ts">
  /** Constraint residuals of the selected start against their tolerances (audit B17). Ported from kinopt-vis panels/diag/Constraints.svelte (see NOTICE). */
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import Loading from '../Loading.svelte'
  import Tolerance from './Tolerance.svelte'
  import type { TolRow } from './tolerance'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  $effect(() => {
    bundle.table('constraint_checks').then((x) => (t = x))
  })
  const NAMES: Record<string, string> = { alpha_sum: '|Σα − 1| per target', beta_sum: '|Σβ − 1| per TF', alpha_bound: 'α bound violation', beta_bound: 'β bound violation' }
  const rows = $derived.by<TolRow[]>(() => {
    if (!t) return []
    const C = str(t, 'check'), L = str(t, 'label'), R = num(t, 'residual'), T = num(t, 'tolerance'), P = bool(t, 'passed')
    return Array.from({ length: t.rows }, (_, i) => ({ group: NAMES[C[i]!] ?? C[i]!, label: L[i]!, residual: R[i], tolerance: T[i], passed: P[i] === true }))
  })
  $effect(() => {
    const C = t ? str(t, 'check') : []
    report.rows = rows.map((r, i) => ({ check: C[i], label: r.label, residual: r.residual, tolerance: r.tolerance, passed: r.passed }))
    const failed = rows.filter((r) => !r.passed).length
    report.notes = [
      `${rows.length - failed} of ${rows.length} checks pass (start ${bundle.meta.selectedStart ?? '?'}). ×: the check's tolerance. Residuals of exactly 0 are drawn at tolerance × 1e-3 (circles) because a log axis has no 0.`,
    ]
  })
</script>

{#if !t}<Loading />{:else}<Tolerance {rows} />{/if}
