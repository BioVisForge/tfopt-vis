<script lang="ts">
  /**
   * Every start's objective recomputed by the engine from its parameters (multistart_parameters), split into the data
   * term and the β regulariser, next to multistart.objective and provenance/diagnostics.json (audit B16). New panel
   * built from the plot wrappers of kinopt-vis (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, BarX, Dot } from '../../plot'
  import type { PanelProps } from '../types'
  import { canResim, loadResim } from '../../resim/load'
  import { LOSS_TYPES } from '../../resim/engine'
  import { hasPenalty, type Penalty } from '../../resim/penalty'
  import { startParams, startRows } from '../../derive/starts'
  import { startObjectives, type StartObjective } from '../../derive/diag-checks'
  import { expTick, fmt } from '../common'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let scale = $state(ps.get<'log' | 'linear'>('scale', 'log'))
  $effect(() => ps.set('scale', scale))
  let res = $state.raw<{ rows: StartObjective[]; lossType: number; penalty?: Penalty; diag: { data: number | null; reg: number | null } | null; error: string | null } | null>(null)
  $effect(() => {
    const diag = bundle.fileEntry('provenance/diagnostics.json')
      ? bundle.json<Record<string, unknown>>('provenance/diagnostics.json').then(
          (d) => ({ data: typeof d.data_fitting_loss === 'number' ? d.data_fitting_loss : null, reg: typeof d.regularization_loss === 'number' ? d.regularization_loss : null }),
          () => null,
        )
      : Promise.resolve(null)
    if (!canResim(bundle)) {
      res = { rows: [], lossType: Number(bundle.meta.config.loss_type ?? 0), diag: null, error: 'resim/ is incomplete in this bundle: the objective cannot be recomputed' }
      return
    }
    Promise.all([loadResim(bundle), startParams(bundle), startRows(bundle), diag])
      .then(([r, p, s, d]) => (res = { rows: startObjectives(r, p, s), lossType: r.lossType, penalty: r.penalty, diag: d, error: null }))
      .catch((e: Error) => (res = { rows: [], lossType: Number(bundle.meta.config.loss_type ?? 0), diag: null, error: e.message }))
  })
  const label = (s: StartObjective) => `start ${s.start}${s.selected ? ' (selected)' : ''}`
  const TERMS = { data: 'data term', regularization: 'regulariser', total: 'total' } as const
  const marks = $derived(
    (res?.rows ?? []).flatMap((s) =>
      (Object.keys(TERMS) as (keyof typeof TERMS)[]).map((k) => ({ row: `${label(s)} · ${TERMS[k]}`, term: TERMS[k], value: Number.isFinite(s[k]) ? s[k] : null, bundle: k === 'total' ? s.bundle : null })),
    ),
  )
  const domain = $derived(marks.map((m) => m.row))
  // a log axis has no 0: zero terms (no regulariser for loss types 0–4) are listed in the data, not drawn
  const drawn = $derived(marks.filter((m) => m.value !== null && (scale === 'linear' || m.value > 0)))
  const ref = $derived(marks.filter((m) => m.bundle !== null && (scale === 'linear' || m.bundle > 0)))
  $effect(() => {
    if (!res) return
    const sel = res.rows.find((s) => s.selected)
    report.rows = res.rows.map((s) => ({
      start: s.start, selected: s.selected, data_term: Number.isFinite(s.data) ? s.data : null, regularization: Number.isFinite(s.regularization) ? s.regularization : null,
      total: Number.isFinite(s.total) ? s.total : null, multistart_objective: s.bundle, abs_difference: s.absDiff,
      diagnostics_data_fitting_loss: s.selected ? (res!.diag?.data ?? null) : null, diagnostics_regularization_loss: s.selected ? (res!.diag?.reg ?? null) : null,
    }))
    const worst = Math.max(0, ...res.rows.map((s) => s.absDiff ?? 0))
    report.notes = res.error
      ? [res.error]
      : [
          ...(res.penalty?.reason ? [res.penalty.reason] : []),
          `Loss type ${res.lossType} (${LOSS_TYPES[res.lossType] ?? 'unknown'}): mean over targets × RNA times of the loss of observed − prediction, plus s·(λ1·Σ|β| + λ2·Σβ²) (type 5) or s·λ1·Σβ² (type 6), λ1 = λ2 = 1e-6${hasPenalty(res.lossType) && res.penalty?.scale != null ? `, s = ${res.penalty.scale.toPrecision(6)} (${res.penalty.lossVersion === 2 ? 'penalty_scale of the run, loss_version 2' : 'no loss_version recorded: the penalty is not scaled'})` : ''}; recomputed by the engine from each start’s α and β.`,
          `Largest |recomputed − multistart.objective| over ${res.rows.length} starts: ${res.penalty?.scale === null ? 'n/a' : fmt(worst, 3)}. × marks multistart.objective on the total row.${scale === 'log' ? ' Zero terms are not drawn on the log axis (listed in the data).' : ''}`,
          sel && res.diag
            ? `Selected start ${sel.start}: diagnostics.json data_fitting_loss = ${res.diag.data === null ? 'n/a' : fmt(res.diag.data, 6)}, regularization_loss = ${res.diag.reg === null ? 'n/a' : fmt(res.diag.reg, 6)}; recomputed ${fmt(sel.data, 6)} and ${fmt(sel.regularization, 6)}.`
            : 'provenance/diagnostics.json is not in this bundle (or unreadable): no reference values for the selected start.',
        ]
  })
</script>

{#if !res}<Loading />{:else}
  <label>Axis <select bind:value={scale}><option value="log">log</option><option value="linear">linear</option></select></label>
  <Plot height={Math.max(140, 16 * domain.length + 60)} grid x={scale === 'log' ? { type: 'log', label: 'Objective (log)', tickFormat: expTick } : { label: 'Objective' }} y={{ type: 'band', label: '', domain }} color={{ scheme: { 'data term': '#0072B2', 'regulariser': '#E69F00', 'total': '#009E73' }, legend: true }}>
    {#if scale === 'linear'}
      <BarX data={drawn} x="value" y="row" fill="term" />
    {:else}
      <Dot data={drawn} x="value" y="row" fill="term" r={5} symbol="square" />
    {/if}
    <Dot data={ref} x="bundle" y="row" r={7} symbol="times" stroke="var(--tov-ink)" strokeWidth={1.5} />
  </Plot>
{/if}
