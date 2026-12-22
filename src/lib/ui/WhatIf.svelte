<script lang="ts">
  /**
   * What-if (audit B23): edit α / β, knock a TF out of one target or of every target, inhibit a TF, load another start,
   * change the transform; the TFOpt model is recomputed in the browser (src/lib/resim, parity-tested against TFOpt's own
   * functions) and compared with the baseline, differences shaded. Adapted from kinopt-vis src/lib/ui/WhatIf.svelte
   * (see NOTICE).
   */
  import { Plot, Line, Dot, DifferenceY, BarX, RuleX } from '../plot'
  import { app } from './state.svelte'
  import { canResim, loadResim, type ResimBundle } from '../resim/load'
  import { runWhatIf, encodeScenario, decodeScenario, type WhatIfResult } from '../resim/whatif'
  import type { Edit } from '../resim/scenario'
  import { hasPenalty } from '../resim/penalty'
  import { csvMarks } from '../derive/provenance'
  import { LOSS_TYPES, type Transform } from '../resim/engine'
  import { startParams, type StartParam } from '../derive/starts'
  import { fmt, symlogTicks, current } from '../panels/common'
  import { toCsv } from '../transforms/table'
  import { download } from '../export/figure'
  import { NO_NAMES } from '../model/names'
  import { setNames } from '../plot/context'

  const b = $derived(app.active)
  const names = $derived(b?.names ?? NO_NAMES)
  setNames(() => names)
  let res = $state.raw<ResimBundle | null>(null)
  let starts = $state.raw<StartParam[]>([])
  let checkErr = $state<number | null>(null)
  let edits = $state<Edit[]>([])
  // new edit form
  let kind = $state<'tf-ko' | 'edge-ko' | 'alpha' | 'beta' | 'inhibit' | 'start' | 'transform'>('tf-ko')
  let value = $state(0.5)
  let renorm = $state(true)
  let factor = $state(0.5)
  let betaComp = $state('')
  let startNo = $state(0)
  let newTransform = $state<Transform>('none')

  $effect(() => {
    const bb = b
    res = null
    if (!bb || !canResim(bb)) return
    // a scenario in the URL (#/whatif?wi=…) is restored once
    const wi = app.route.params.wi
    edits = (wi ? decodeScenario(wi) : null) ?? []
    Promise.all([loadResim(bb), bb.hasTable('multistart_parameters') ? startParams(bb) : Promise.resolve([])]).then(([r, sp]) => {
      // the engine against the bundle's Estimated, live
      let err = 0
      for (const t of r.model.targets) {
        const est = r.estimated.get(t.mrna)
        if (est) t.prediction.forEach((v, i) => Number.isFinite(est[i]) && (err = Math.max(err, Math.abs(v - est[i]))))
      }
      checkErr = err
      starts = sp
      startNo = sp[0]?.start ?? 0
      res = r
    })
  })
  const result = $derived<WhatIfResult | null>(res ? runWhatIf(res, $state.snapshot(edits) as Edit[], starts) : null)
  const tfs = $derived(res ? [...new Set(res.input.betas.map((x) => x.tf))].sort() : [])
  const sel = $derived(res ? (res.model.targets.find((t) => t.mrna === app.ctx.target) ?? res.model.targets[0]) : null)
  const tf = $derived(current(tfs, app.ctx.tf))
  const comps = $derived(res ? res.input.betas.filter((x) => x.tf === tf).map((x) => x.component ?? '') : [])
  const startIds = $derived([...new Set(starts.map((s) => s.start))])
  $effect(() => {
    // keep the scenario in the URL so it can be shared
    if (!b || app.route.section !== 'whatif') return
    const wi = edits.length ? encodeScenario($state.snapshot(edits) as Edit[]) : ''
    const h = `#/whatif${wi ? `?wi=${wi}` : ''}`
    if (location.hash !== h) try { history.replaceState(null, '', h) } catch { /* file:// in Chromium */ }
  })
  function add() {
    if (!sel || !tf) return
    let e: Edit | null = null
    const noEdge = () => void (app.toast = names.text(`${tf} has no edge to ${sel!.mrna}`))
    if (kind === 'edge-ko') {
      if (!sel.tfs.includes(tf)) return noEdge()
      e = { kind: 'knockout', tf, mrna: sel.mrna, renormalize: renorm }
    } else if (kind === 'tf-ko') e = { kind: 'knockout', tf, mrna: null, renormalize: renorm }
    else if (kind === 'alpha') {
      if (!sel.tfs.includes(tf)) return noEdge()
      e = { kind: 'alpha', mrna: sel.mrna, tf, value, renormalize: renorm }
    } else if (kind === 'beta') e = { kind: 'beta', tf, component: (betaComp || comps[0] || '') || null, value, renormalize: renorm }
    else if (kind === 'inhibit') e = { kind: 'inhibit', tf, factor }
    else if (kind === 'start') e = { kind: 'start', start: startNo }
    else if (kind === 'transform') e = { kind: 'transform', transform: newTransform }
    if (e) edits = [...edits, e]
  }
  const describe = (e: Edit) =>
    e.kind === 'alpha' ? `α ${e.mrna} ← ${e.tf} = ${e.value}${e.renormalize ? ' (others renormalised)' : ''}`
    : e.kind === 'beta' ? `β ${e.tf} ${e.component ?? '(TF-level)'} = ${e.value}${e.renormalize ? ' (others renormalised)' : ''}`
    : e.kind === 'knockout' ? `knock out ${e.tf} ${e.mrna ? `from ${e.mrna}` : 'from every target'}${e.renormalize ? ' (others renormalised)' : ''}`
    : e.kind === 'inhibit' ? `inhibit ${e.tf} × ${e.factor}`
    : e.kind === 'start' ? `weights of start ${e.start}` : `transform ${e.transform}`
  const curve = $derived.by(() => {
    if (!result || !sel) return []
    const c = result.curves.get(sel.mrna)
    if (!c) return []
    return result.time.map((t, i) => ({ time: t, baseline: c.baseline[i], modified: c.modified[i] })).filter((r) => Number.isFinite(r.baseline) && Number.isFinite(r.modified))
  })
  const obsPts = $derived.by(() => {
    if (!result || !sel || !res) return []
    const o = res.observed.get(sel.mrna)
    return o ? result.time.map((t, i) => ({ time: t, value: o[i] })).filter((r) => Number.isFinite(r.value)) : []
  })
  const dmax = $derived(Math.max(1e-9, ...(result?.targets ?? []).map((x) => Math.abs(x.deltaAuc)).filter(Number.isFinite)))
  const changed = $derived([...(result?.targets ?? [])].sort((x, y) => Math.abs(y.deltaAuc) - Math.abs(x.deltaAuc)))
  function csv() {
    download('whatif.csv', new Blob([csvMarks(b) + `# tfopt-vis what-if on ${b?.meta.bundleId}${b?.verified ? '' : ' (UNVERIFIED)'}\n# edits: ${edits.map(describe).join('; ') || 'none'}; transform ${result?.transform}\n# delta_auc = AUC(baseline - scenario) over minutes (TFOpt's knockout sign)\n` + toCsv(names.rows(changed.map((s) => ({ mrna: s.mrna, baseline_auc: s.baselineAuc, scenario_auc: s.modifiedAuc, delta_auc: s.deltaAuc, delta_peak: s.deltaPeak, dominant_before: s.dominantBefore, dominant_after: s.dominantAfter, sum_alpha: s.sumAlpha }))))], { type: 'text/csv' }))
  }
</script>

<section class="wi" aria-labelledby="wi-title">
  <h1 id="wi-title">What-if</h1>
  {#if !b}<p>Open a bundle.</p>
  {:else if !canResim(b)}
    <p class="err" data-testid="whatif-unavailable">This bundle has no resim/ files ({b.missingReason('resim') ?? 'not listed in the manifest'}), so the model cannot be recomputed.</p>
  {:else if !res || !result}<p>Loading the model…</p>
  {:else}
    <p class="lede">The TFOpt model y_j(t) = transform(Σ_i α_ji (β_i0 X_i(t) + Σ_s β_is S_is(t))) recomputed in this tab from resim/ (no network). Baseline check: the recomputed prediction differs from the bundle’s Estimated by at most <b data-testid="whatif-check">{fmt(checkErr ?? NaN, 2)}</b>.</p>
    <div class="controls" role="group" aria-label="Add an edit">
      <label>Edit <select bind:value={kind} data-testid="whatif-kind">
        <option value="tf-ko">knock the TF out of every target</option>
        <option value="edge-ko">knock the TF out of the target</option>
        <option value="alpha">set α of the edge</option>
        <option value="beta">set β of a component</option>
        <option value="inhibit">inhibit the TF’s activity</option>
        {#if startIds.length}<option value="start">use another start’s weights</option>{/if}
        <option value="transform">change the prediction transform</option>
      </select></label>
      <span class="ctx">target <b>{names.label(sel?.mrna ?? '—')}</b>, TF <b>{names.label(tf)}</b> (context bar)</span>
      {#if kind === 'alpha' || kind === 'beta'}<label>value <input type="number" step="0.05" bind:value={value} style="width:6em" /></label>{/if}
      {#if kind === 'alpha' || kind === 'beta' || kind === 'tf-ko' || kind === 'edge-ko'}<label><input type="checkbox" bind:checked={renorm} /> renormalise the others (Σ = 1)</label>{/if}
      {#if kind === 'beta'}<label>component <select bind:value={betaComp}>{#each comps as c}<option value={c}>{c || '(TF-level)'}</option>{/each}</select></label>{/if}
      {#if kind === 'inhibit'}<label>factor <input type="number" min="0" max="1" step="0.1" bind:value={factor} style="width:5em" /></label>{/if}
      {#if kind === 'start'}<label>start <select bind:value={startNo}>{#each startIds as s}<option value={s}>{s}</option>{/each}</select></label>{/if}
      {#if kind === 'transform'}<label>transform <select bind:value={newTransform}><option value="none">none</option><option value="clip">clip</option><option value="softplus">softplus</option></select></label>{/if}
      <button class="primary" onclick={add} data-testid="whatif-add">Add</button>
    </div>
    <ol class="edits" data-testid="whatif-edits">
      {#each edits as e, i}<li>{names.text(describe(e))} <button class="ghost" aria-label={`Remove edit ${i + 1}`} onclick={() => (edits = edits.filter((_, j) => j !== i))}>×</button></li>{/each}
      {#if !edits.length}<li class="dim">No edits: the scenario equals the run (transform {res.transform}).</li>{/if}
    </ol>
    <p><button onclick={() => (edits = [])} disabled={!edits.length}>Reset</button> <button onclick={csv} data-testid="whatif-csv">Changes (CSV)</button></p>
    {#if result.violations.length}<div class="warn" data-testid="whatif-violations"><b>Outside TFOpt’s constraints</b> (the fit never produces these weights):<ul>{#each result.violations.slice(0, 8) as v}<li>{names.text(v)}</li>{/each}</ul></div>{/if}
    {#if res.penalty.reason}<p class="warn" data-testid="whatif-penalty">{res.penalty.reason}</p>{/if}
    {#if result.fit}
      <table class="tbl" data-testid="whatif-fit"><thead><tr><th></th><th scope="col">SSE</th><th scope="col">RMSE</th><th scope="col">R² (pooled, as TFOpt)</th><th scope="col">objective (loss {res.lossType}: {LOSS_TYPES[res.lossType] ?? '?'})</th><th scope="col">of which β regulariser</th></tr></thead>
        <tbody><tr><th scope="row">baseline</th><td>{fmt(result.fit.baseline.sse, 5)}</td><td>{fmt(result.fit.baseline.rmse, 4)}</td><td>{fmt(result.fit.baseline.r2, 4)}</td><td>{fmt(result.fit.baseline.objective.total, 5)}</td><td>{fmt(result.fit.baseline.objective.regularization, 3)}</td></tr>
        <tr><th scope="row">scenario</th><td>{fmt(result.fit.modified.sse, 5)}</td><td>{fmt(result.fit.modified.rmse, 4)}</td><td>{fmt(result.fit.modified.r2, 4)}</td><td>{fmt(result.fit.modified.objective.total, 5)}</td><td>{fmt(result.fit.modified.objective.regularization, 3)}</td></tr></tbody></table>
      {#if hasPenalty(res.lossType) && res.penalty.scale !== null}<p class="dim" data-testid="whatif-scale">λ1 = λ2 = 1e-6; s = {fmt(res.penalty.scale, 4)}{res.penalty.lossVersion === 1 ? ' (loss version 1 does not scale the penalty)' : ', the penalty scale recorded in the bundle; edits do not change it'}.</p>{/if}
    {/if}
    <div class="two">
      <div data-figure="whatif-target">
        <h3>{names.label(sel?.mrna ?? '')}: baseline vs scenario</h3>
        <Plot height={260} grid x={{ type: 'symlog', ticks: symlogTicks(Math.max(1, ...result.time)), label: 'Time (min), symlog' }} y={{ label: 'Prediction' }} color={{ scheme: { baseline: '#0072B2', scenario: '#D55E00', observed: '#1d2330' }, legend: true }}>
          <DifferenceY data={curve} x="time" y1="baseline" y2="modified" positiveFill="#D55E00" negativeFill="#0072B2" fillOpacity={0.2} />
          <Line data={curve.map((r) => ({ time: r.time, v: r.baseline, s: 'baseline' }))} x="time" y="v" stroke="s" strokeWidth={2} />
          <Line data={curve.map((r) => ({ time: r.time, v: r.modified, s: 'scenario' }))} x="time" y="v" stroke="s" strokeWidth={2} strokeDasharray="5 3" />
          <Dot data={obsPts.map((o) => ({ ...o, s: 'observed' }))} x="time" y="value" fill="s" symbol="square" r={3} />
        </Plot>
      </div>
      <div data-figure="whatif-targets">
        <h3>ΔAUC per target (baseline − scenario)</h3>
        <Plot height={Math.max(160, 20 * changed.length + 60)} grid x={{ label: 'ΔAUC (positive: the scenario lowers the target)', domain: [-dmax, dmax] }} y={{ type: 'band', label: '', domain: changed.map((c) => c.mrna) }}>
          <BarX data={changed} x="deltaAuc" y="mrna" fill={(d: any) => (d.deltaAuc >= 0 ? '#009E73' : '#D55E00')} />
          <RuleX data={[0]} stroke="var(--tov-ink)" />
        </Plot>
      </div>
    </div>
    <table class="tbl" data-testid="whatif-table"><thead><tr><th scope="col">target</th><th scope="col">ΔAUC</th><th scope="col">Δpeak</th><th scope="col">dominant before → after</th><th scope="col">Σα</th></tr></thead>
      <tbody>{#each changed as c}<tr class:moved={c.dominantBefore !== c.dominantAfter}><th scope="row">{names.label(c.mrna)}</th><td>{fmt(c.deltaAuc, 4)}</td><td>{fmt(c.deltaPeak, 4)}</td><td>{names.label(c.dominantBefore ?? 'none')} → {names.label(c.dominantAfter ?? 'none (no contribution)')}</td><td>{fmt(c.sumAlpha, 6)}</td></tr>{/each}</tbody>
    </table>
    <p class="dim">ΔAUC uses TFOpt’s knockout sign: AUC over minutes of baseline − scenario; knocking one TF out of one target without renormalising reproduces the bundle’s knockout_effects row. Not offered: refitting, editing input series.</p>
  {/if}
</section>

<style>
  .wi h1 { font-size: 1.35rem; margin: 0 0 6px; }
  .lede, .dim { color: var(--tov-ink-2); font-size: var(--tov-text-sm); }
  .controls { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; background: var(--tov-surface); border: 1px solid var(--tov-border); border-radius: var(--tov-radius); padding: 8px 12px; font-size: var(--tov-text-sm); }
  .ctx { color: var(--tov-ink-2); }
  .edits { font-size: var(--tov-text-sm); }
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  h3 { font-size: var(--tov-text-sm); margin: 8px 0 2px; }
  .tbl { border-collapse: collapse; font-size: var(--tov-text-sm); margin: 6px 0; background: var(--tov-surface); }
  .tbl th, .tbl td { padding: 3px 10px; border-bottom: 1px solid var(--tov-border); text-align: left; }
  tr.moved { background: var(--tov-warn-bg); }
  .warn { background: var(--tov-warn-bg); color: var(--tov-warn-ink); padding: 6px 10px; border-radius: 6px; font-size: var(--tov-text-sm); }
  .err { color: var(--tov-bad-ink); }
</style>
