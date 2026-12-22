<script lang="ts">
  /**
   * Is each TF's β split set by the data or by the L2 term? Curvature of the data term along the Σβ-preserving
   * directions against the regulariser's, the split's distance from the equal split and its spread over near-best
   * starts (audit B13; derive/starts-beta-split.ts).
   */
  import { untrack } from 'svelte'
  import { Plot, Dot, RuleX, RuleY } from '../../plot'
  import type { PanelProps } from '../types'
  import { startParams, startRows, type StartParam, type StartRow } from '../../derive/starts'
  import { nearBest, paramSpread, NEAR_TOLERANCES } from '../../derive/starts-near'
  import { betaSplits, NULL_REL, type BetaSplit } from '../../derive/starts-beta-split'
  import { loadResim, type ResimBundle } from '../../resim/load'
  import { LAM1, LAM2, LOSS_TYPES } from '../../resim/engine'
  import { current, expTick } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { topDown } from './order'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let data = $state.raw<{ r: ResimBundle; s: StartRow[]; p: StartParam[] } | null>(null)
  let error = $state<string | null>(null)
  let threshold = $state(ps.get('threshold', 10))
  let rel = $state(ps.get('rel', 1e-3))
  $effect(() => ps.set('threshold', threshold))
  $effect(() => ps.set('rel', rel))
  $effect(() => {
    Promise.all([loadResim(bundle), startRows(bundle), startParams(bundle)])
      .then(([r, s, p]) => (data = { r, s, p }))
      .catch((e) => (error = String(e?.message ?? e)))
  })
  const thr = $derived(Number.isFinite(threshold) && threshold > 0 ? threshold : 10)
  const splits = $derived<BetaSplit[]>(data ? betaSplits(data.r.model, data.r.lossType, data.r.penalty.scale, thr) : [])
  const near = $derived(nearBest(data?.s ?? [], rel))
  const selStart = $derived((data?.s ?? []).find((r) => r.selected)?.start ?? null)
  const spread = $derived(new Map(paramSpread((data?.p ?? []).filter((p) => p.parameter === 'beta'), near.starts, selStart).map((x) => [`${x.tf}\u0000${x.component ?? ''}`, x])))
  const verdict = (s: BetaSplit) => (s.notDetermined ? 'not determined by the data' : s.setByRegulariser ? 'set by the regulariser' : Number.isNaN(s.rho) ? 'regulariser not known' : 'determined by the data')
  const COL = { 'determined by the data': '#009E73', 'set by the regulariser': '#E69F00', 'not determined by the data': '#D55E00', 'regulariser not known': '#999999' }
  const tfs = $derived(splits.map((s) => s.tf))
  const selTf = $derived(current(tfs, app.ctx.tf))
  /** zeros cannot sit on a log axis: λ_min = 0 is drawn at 1e-12·trace(H) (or 1e-20), listed as 0 in the data */
  const floorOf = (s: BetaSplit) => (s.trace > 0 ? NULL_REL * s.trace : 1e-20)
  const curv = $derived(splits.map((s) => ({ tf: s.tf, kind: verdict(s), x: s.lambdaMin > 0 ? s.lambdaMin : floorOf(s), zero: !(s.lambdaMin > 0), rho: s.rho, floor: floorOf(s), sel: s.tf === selTf })))
  const ratios = $derived(splits.filter((s) => s.ratio !== null).map((s) => ({ tf: s.tf, kind: verdict(s), ratio: Math.max(s.ratio!, 1e-12) })))
  const lab = (tf: string, c: string | null) => `${tf} ${c ?? '(TF-level)'}`
  const comps = $derived(
    splits.flatMap((s) =>
      s.components.map((c, i) => {
        const sp = spread.get(`${s.tf}\u0000${c ?? ''}`)
        return { tf: s.tf, component: c, label: lab(s.tf, c), beta: s.betas[i], equal: s.equal, min: sp?.min ?? null, max: sp?.max ?? null, spread: sp?.spread ?? null, values: sp?.values ?? [], kind: verdict(s), direction: s.direction[i] }
      }),
    ),
  )
  const pts = $derived(comps.flatMap((c) => c.values.map((v) => ({ label: c.label, value: v }))))
  const pick = (_e: Event, d: any) => app.setCtx('tf', d.tf)
  $effect(() => {
    report.rows = comps.map((c) => {
      const s = splits.find((x) => x.tf === c.tf)!
      return {
        tf: c.tf, component: c.component, beta: c.beta, equal_split: c.equal, deviation_from_equal: c.beta - c.equal, least_determined_direction: c.direction,
        near_best_min: c.min, near_best_max: c.max, near_best_spread: c.spread, near_best_starts: c.values.length,
        lambda_min: s.lambdaMin, trace_h: s.trace, rho: Number.isNaN(s.rho) ? null : s.rho, ratio: s.ratio, distance_from_equal: s.distEqual, n_targets: s.nTargets,
        set_by_regulariser: s.setByRegulariser, not_determined_by_data: s.notDetermined,
      }
    })
    const lt = data?.r.lossType ?? 0
    const s = data?.r.penalty.scale ?? null
    const rho = (lam: string, v: number) => (s === null ? 'not known' : s === 1 ? `2·${lam} = ${2 * v}` : `2·s·${lam} = ${(2 * v * s).toPrecision(4)} (s = ${s.toPrecision(4)}, the penalty scale of the run: the mean variance over time of the observed series)`)
    const reg = splits.filter((s) => s.setByRegulariser).map((s) => s.tf)
    const nd = splits.filter((s) => s.notDetermined).map((s) => s.tf)
    const skipped = splits.filter((s) => s.skipped.length).map((s) => `${s.tf}: ${s.skipped.map((c) => c ?? 'TF-level').join(', ')}`)
    const one = data ? [...data.r.model.tfs.values()].filter((t) => t.components.filter((c) => c.hasSignal).length < 2).map((t) => t.tf) : []
    report.notes = [
      ...(data?.r.penalty.reason ? [data.r.penalty.reason] : []),
      `Method: for each TF with ≥ 2 β components, the Gauss–Newton curvature of the data term (mean over targets × RNA times of the squared residual) with respect to the TF’s β at the selected start, H = (2/N)·Σ_j Σ_t (f′(raw_jt)·α_ji)²·x_t x_tᵀ (x_t = the component series at time t, j = the TF’s targets, raw = Σ_i α_ji·A_i(t) before the transform, N = targets × RNA times), projected onto the directions that keep Σβ (the constraint Σβ = 1); λ_min is its smallest eigenvalue, the curvature along the least determined split. It is the exact Hessian for transform “none” and the Gauss–Newton approximation (no f″ term) for clip and softplus${data ? ` (this run: ${data.r.transform})` : ''}${lt >= 1 && lt <= 4 ? `; loss type ${lt} (${LOSS_TYPES[lt]}) is not a squared error, so H is the squared-error curvature, shown for reference` : ''}.`,
      `Regulariser: loss type ${lt} (${LOSS_TYPES[lt] ?? 'unknown'}) → ρ = ${lt === 5 ? rho('λ2', LAM2) : lt === 6 ? rho('λ1', LAM1) : '0 (no β penalty)'} in every direction. Flags: “set by the regulariser” when ρ > 0 and λ_min < ${thr}·ρ; “not determined by the data” when λ_min ≤ ${NULL_REL}·trace(H). The L2 term pulls a weakly determined split towards the equal split (the minimum-norm β with the same Σβ); the bottom plot shows each β, the equal split (×) and its range over the near-best starts (δ = ${rel}, ${near.starts.size} start(s)).`,
      'Reference run (TFOpt 0.2.0 finding): MYC’s TF-level β against S_77 was 0.20/0.80 in an earlier run and 0.55/0.45 in 0.2.0, near the equal split: a split the data barely determine, pinned by the L2 term.',
      `${splits.length} TF(s) analysed${one.length ? `; skipped (fewer than 2 components with a series): ${one.join(', ')}` : ''}. ${s === null && data ? 'Whether the regulariser sets a split is not known.' : reg.length ? `Set by the regulariser: ${reg.join(', ')}.` : 'No split is set by the regulariser.'} ${nd.length ? `Not determined by the data: ${nd.join(', ')}.` : 'Every split is determined by the data.'}${skipped.length ? ` Components without a series (not in H): ${skipped.join('; ')}.` : ''} Click a TF to select it.`,
    ]
  })
</script>

{#if error}<p class="err">Could not recompute the model: {error}</p>{:else if !data}<Loading />{:else}
  <label>Flag “set by the regulariser” when λ_min &lt; <input type="number" min="0.1" step="1" bind:value={threshold} style="width:5em" /> × ρ</label>
  <label>Near-best tolerance δ (relative) <select bind:value={rel}>{#each NEAR_TOLERANCES as v (v)}<option value={v}>{v}</option>{/each}</select></label>
  {#if !splits.length}<p class="err">No TF has two or more β components with a series: no split to analyse.</p>{/if}
  <Plot title="Curvature along the least determined β split" height={Math.max(120, 30 * splits.length + 70)} grid inset={14} x={{ type: 'log', label: 'curvature (log): ● λ_min of the data term, × ρ of the regulariser', tickFormat: expTick }} y={{ type: 'band', label: '', domain: topDown(tfs), tickFormat: (d: string) => (d === selTf ? `▶ ${d}` : d) }} color={{ scheme: COL, legend: true }}>
    <Dot data={curv.filter((c) => c.rho > 0)} x="rho" y="tf" r={6} symbol="times" stroke="var(--tov-ink-2)" strokeWidth={1.5} />
    <Dot data={curv} x="floor" y="tf" r={4} symbol="diamond2" stroke="var(--tov-ink-3)" />
    <Dot data={curv} x="x" y="tf" r={6} fill="kind" symbol={(d: any) => (d.zero ? 'circle' : 'square')} onclick={pick} />
    <Dot data={curv.filter((d) => d.sel)} x="x" y="tf" r={10} fill="transparent" stroke="#D55E00" strokeWidth={2} />
  </Plot>
  {#if ratios.length}
    <Plot title="λ_min / ρ (data curvature over regulariser curvature)" height={Math.max(110, 30 * ratios.length + 60)} grid inset={14} x={{ type: 'log', label: `λ_min / ρ (log); rule at the threshold ${thr}`, tickFormat: expTick }} y={{ type: 'band', label: '', domain: topDown(ratios.map((r) => r.tf)) }} color={{ scheme: COL }}>
      <RuleX data={[thr]} stroke="var(--tov-ink)" strokeDasharray="4 3" />
      <Dot data={ratios} x="ratio" y="tf" r={6} fill="kind" onclick={pick} />
    </Plot>
  {/if}
  <Plot title="β per component: selected start (●), equal split (×), near-best range (grey)" height={Math.max(140, 20 * comps.length + 70)} grid inset={14} x={{ label: 'β' }} y={{ type: 'band', label: '', domain: topDown(comps.map((c) => c.label)) }} color={{ scheme: COL }}>
    <RuleY data={comps.filter((c) => c.min !== null)} y="label" x1="min" x2="max" stroke="#bbbbbb" strokeWidth={6} />
    <Dot data={pts} x="value" y="label" r={2.5} fill="#56B4E9" />
    <Dot data={comps} x="equal" y="label" r={5} symbol="times" stroke="var(--tov-ink-2)" strokeWidth={1.5} />
    <Dot data={comps} x="beta" y="label" r={5} fill="kind" onclick={pick} />
  </Plot>
  <p class="legend">Bottom plot: ● β at the selected start (colour = verdict), × the equal split, grey the range over the near-best starts (small dots: each start). Top: the hollow diamond marks 1e-12·trace(H), the “not determined” floor.</p>
{/if}
<style>
  .err { color: var(--tov-ink-2); font-size: var(--tov-text-sm); }
  .legend { font-size: var(--tov-text-xs); color: var(--tov-ink-2); margin: 0; }
</style>
