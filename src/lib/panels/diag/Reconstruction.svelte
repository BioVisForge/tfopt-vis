<script lang="ts">
  /**
   * TFOpt's check that Estimated is reproduced from the series, α, β and the transform, per target, next to the
   * viewer's own recomputation with the engine (audit B18). Adapted from kinopt-vis panels/diag/Reconstruction.svelte
   * (see NOTICE).
   */
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { bool, num, str } from '../../transforms/table'
  import { canResim, loadResim } from '../../resim/load'
  import { viewerReconstruction, type ViewerReconstruction } from '../../derive/diag-checks'
  import Loading from '../Loading.svelte'
  import Tolerance from './Tolerance.svelte'
  import type { TolRow } from './tolerance'

  let { bundle, report }: PanelProps = $props()
  let t = $state.raw<Table | null>(null)
  let mine = $state.raw<ViewerReconstruction[] | null>(null)
  let err = $state.raw<string | null>(null)
  $effect(() => {
    const viewer: Promise<{ v: ViewerReconstruction[] | null; e: string | null }> = canResim(bundle)
      ? loadResim(bundle).then((r) => ({ v: viewerReconstruction(r), e: null }), (e: Error) => ({ v: null, e: e.message }))
      : Promise.resolve({ v: null, e: 'resim/ is incomplete in this bundle' })
    Promise.all([bundle.table('reconstruction'), viewer]).then(([x, v]) => {
      err = v.e
      mine = v.v
      t = x
    })
  })
  const G_BUNDLE = 'TFOpt: max |reconstructed − estimated| per target'
  const G_VIEWER = 'Viewer: max |engine prediction − estimated| per target'
  const bundleRows = $derived.by(() => {
    if (!t) return []
    const M = str(t, 'mrna'), E = num(t, 'max_abs_error'), T = num(t, 'tolerance'), R = bool(t, 'reproduced')
    return Array.from({ length: t.rows }, (_, i) => ({ mrna: M[i]!, error: Number.isFinite(E[i]) ? E[i] : null, tolerance: T[i], reproduced: R[i] === true }))
  })
  const tol = $derived(new Map(bundleRows.map((r) => [r.mrna, r.tolerance])))
  const viewerRows = $derived(
    (mine ?? []).map((v) => {
      const tl = tol.get(v.mrna) ?? NaN
      return { ...v, tolerance: tl, passed: v.maxAbsError !== null && v.nullMismatch === 0 && v.maxAbsError <= tl }
    }),
  )
  const rows = $derived<TolRow[]>([
    ...bundleRows.filter((r) => r.error !== null).map((r) => ({ group: G_BUNDLE, label: r.mrna, residual: r.error!, tolerance: r.tolerance, passed: r.reproduced })),
    ...viewerRows.filter((r) => r.maxAbsError !== null && Number.isFinite(r.tolerance)).map((r) => ({ group: G_VIEWER, label: r.mrna, residual: r.maxAbsError!, tolerance: r.tolerance, passed: r.passed })),
  ])
  $effect(() => {
    const vm = new Map(viewerRows.map((r) => [r.mrna, r]))
    report.rows = bundleRows.map((r) => {
      const v = vm.get(r.mrna)
      return { target: r.mrna, max_abs_error: r.error, tolerance: r.tolerance, reproduced: r.reproduced, viewer_max_abs_error: v?.maxAbsError ?? null, viewer_null_mismatch: v?.nullMismatch ?? null, viewer_reproduced: v ? v.passed : null }
    })
    report.notes = [
      `${bundleRows.filter((r) => r.reproduced).length} of ${bundleRows.length} targets reproduced by TFOpt’s own check (reconstruction).`,
      mine
        ? `${viewerRows.filter((r) => r.passed).length} of ${viewerRows.length} reproduced by the viewer: transform(Σ α·A) from resim/tf_series, α and β (the engine) against tables/estimated, with the same tolerance.${viewerRows.some((r) => r.nullMismatch) ? ' Some times are missing on one side only (see data).' : ''}`
        : `The viewer could not recompute the prediction (${err ?? 'unknown reason'}).`,
    ]
  })
</script>

{#if !t}<Loading />{:else}<Tolerance {rows} />{/if}
