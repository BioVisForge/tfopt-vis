<script lang="ts">
  /**
   * Run overview. Layout from phoskintime-vis src/lib/ui/Overview.svelte (see NOTICE); content from the TFOpt
   * manifest and tables: the tiles of TFOpt's GUI, the model card (S10), counts (N2), provenance.
   */
  import type { LoadedBundle } from '../model/bundle'
  import { app, SECTIONS } from './state.svelte'
  import { fmt } from '../panels/common'
  import { PANELS } from '../panels/registry'
  import { availability } from '../panels/availability'
  import { shownSetting } from '../derive/provenance'
  import NetworkProvenance from './NetworkProvenance.svelte'
  import { overviewFacts, type OverviewFacts } from '../derive/overview'

  let { bundle }: { bundle: LoadedBundle } = $props()
  const m = $derived(bundle.meta)
  let facts = $state.raw<OverviewFacts | null>(null)
  let model = $state.raw<{ equation?: string; transform?: string; transforms?: Record<string, string>; constraints?: Record<string, string> } | null>(null)
  let logName = $state('')
  let logText = $state('')
  let err = $state<string | null>(null)
  $effect(() => {
    const b = bundle
    facts = null
    overviewFacts(b).then((f) => (facts = f)).catch((e) => (err = (e as Error).message))
    if (b.fileEntry('resim/model.json')) b.json<typeof model>('resim/model.json').then((x) => (model = x))
  })
  const logs = $derived(m.files.filter((f) => f.path.startsWith('provenance/logs/')).map((f) => f.path))
  $effect(() => {
    const p = logName || logs[0]
    if (!p) return
    bundle.text(p).then((t) => (logText = t))
  })
  const configRows = $derived(Object.entries(m.config).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(shownSetting(v))]))
  const provFiles = $derived(m.files.filter((f) => f.kind === 'provenance'))
  /** 1.1 also lists the files the user gave. */
  const inputs = $derived([...m.sourceInputs.map((i) => ({ ...i, stage: 'as given' })), ...m.inputs.map((i) => ({ ...i, stage: 'as read by the model' }))])
  const unavailable = $derived(PANELS.filter((p) => !availability(p, bundle).ok))
</script>

<section class="ov" aria-labelledby="ov-title">
  <h1 id="ov-title">Run overview</h1>
  <dl class="lede">
    <div><dt>Bundle</dt><dd>{bundle.label}</dd></div>
    <div><dt>TFOpt</dt><dd>{m.tfoptVersion}{#if m.gitCommit} at <code>{m.gitCommit.slice(0, 7)}</code>{m.gitDirty ? ' (dirty)' : ''}{/if}</dd></div>
    <div><dt>Method</dt><dd>{String(m.config.method ?? '—')}, {String(m.config.n_starts ?? '?')} starts, loss {String(m.config.loss_type ?? '—')}</dd></div>
    <div><dt>Prediction transform</dt><dd data-testid="ov-transform">{m.modelVariant ?? '—'}</dd></div>
    <div><dt>Run finished</dt><dd>{m.runCreatedUtc ?? '—'}</dd></div>
    {#if m.doi}<div><dt>DOI</dt><dd>{m.doi}</dd></div>{/if}
  </dl>
  {#if err}<p class="warn">{err}</p>{/if}
  <div class="tiles">
    <div class="tile" data-testid="tile-verify">
      <span class="k">Verification</span>
      <span class="v" class:good={bundle.verified} class:badv={!bundle.verified}>{bundle.verified ? '✔ verified' : '✖ unverified'}</span>
      <span class="s">{m.files.length} files: sha256, size, contract columns and dtypes</span>
    </div>
    {#if facts}
      <div class="tile" data-testid="tile-objective"><span class="k">Objective</span><span class="v">{fmt(facts.objective ?? NaN, 4)}</span><span class="s">{facts.objectiveLabel ?? 'selected start'} · start {m.selectedStart ?? '?'}</span></div>
      <div class="tile"><span class="k">SSE</span><span class="v">{fmt(facts.sse ?? NaN, 4)}</span><span class="s">RMSE {fmt(facts.rmse ?? NaN, 3)}</span></div>
      <div class="tile" data-testid="tile-r2"><span class="k">R²</span><span class="v">{fmt(facts.r2 ?? NaN, 3)}</span><span class="s">TFOpt's R-squared (1 − SS_res/SS_tot)</span></div>
      <div class="tile" data-testid="tile-starts"><span class="k">Starts converged</span><span class="v">{facts.startsConverged}/{facts.starts}</span><span class="s">{facts.startsAccepted} accepted (converged, feasible, KKT passed)</span></div>
      {#if facts.constraints}<div class="tile" data-testid="tile-constraints"><span class="k">Constraint checks</span><span class="v" class:good={facts.constraints.passed === facts.constraints.total} class:badv={facts.constraints.passed < facts.constraints.total}>{facts.constraints.passed}/{facts.constraints.total}</span><span class="s">Σα = 1, Σβ = 1 and bounds</span></div>{/if}
      {#if facts.kkt}<div class="tile" data-testid="tile-kkt"><span class="k">KKT conditions</span><span class="v" class:good={facts.kkt.passed === facts.kkt.total} class:badv={facts.kkt.passed < facts.kkt.total}>{facts.kkt.passed}/{facts.kkt.total}</span><span class="s">selected start, multipliers {facts.kkt.source ?? '—'}</span></div>{/if}
      {#if facts.negative}<div class="tile" data-testid="tile-negative"><span class="k">Negative-prediction targets</span><span class="v" class:good={facts.negative.flagged === 0} class:badv={facts.negative.flagged > 0}>{facts.negative.flagged}</span><span class="s">of {facts.negative.total} targets (prediction_check, before the transform)</span></div>{/if}
      {#if facts.reconstruction}<div class="tile"><span class="k">Reconstruction</span><span class="v" class:good={facts.reconstruction.passed === facts.reconstruction.total} class:badv={facts.reconstruction.passed < facts.reconstruction.total}>{facts.reconstruction.passed}/{facts.reconstruction.total}</span><span class="s">targets where Estimated is reproduced</span></div>{/if}
    {/if}
  </div>
  {#if facts && !facts.parameterOrderOk}
    <p class="warn" data-testid="ov-param-order">The α / β tables are not in the order TFOpt recorded (manifest.parameter_order_sha256 does not match): per-start weights cannot be trusted to line up.</p>
  {/if}
  {#if facts?.startArray && !facts.startArray.ok}
    <p class="warn" data-testid="ov-start-array">{facts.startArray.message}</p>
  {/if}
  {#if facts?.selectedNotAccepted}
    <p class="warn" data-testid="ov-selected-not-accepted">The selected start ({m.selectedStart}) is not accepted (converged, feasible and KKT passed): no start was, so TFOpt kept the best feasible one. Treat this fit with care; see Starts & identifiability.</p>
  {/if}
  {#if facts}
    <h2>Size</h2>
    <dl class="counts" data-testid="ov-counts">
      <div><dt>target mRNAs</dt><dd>{facts.targets}</dd></div>
      <div><dt>TFs</dt><dd>{facts.tfs}</dd></div>
      <div><dt>edges (α)</dt><dd>{facts.edges}</dd></div>
      <div><dt>β components</dt><dd>{facts.betas}</dd></div>
      <div><dt>time points</dt><dd>{facts.timePoints}</dd></div>
      <div><dt>knockout rows</dt><dd>{facts.knockouts ?? '—'}</dd></div>
      <div><dt>TF-level series</dt><dd data-testid="ov-sources">{Object.entries(facts.sources).map(([k, v]) => `${v} ${k}`).join(', ') || '—'}</dd></div>
    </dl>
  {/if}
  {#if model}
    <h2>Model</h2>
    <div class="model" data-testid="ov-model">
      <p><code>{model.equation}</code></p>
      <p>Transform of this run: <b>{model.transform}</b>{#if model.transforms?.[model.transform ?? '']} = <code>{model.transforms[model.transform ?? '']}</code>{/if}</p>
      {#if model.constraints}<ul>{#each Object.entries(model.constraints) as [k, v]}<li>{k}: {v}</li>{/each}</ul>{/if}
    </div>
  {/if}
  {#if m.warnings.length || bundle.warnings.length || m.missing.length || m.skipped.length}
    <h2>Warnings, missing and skipped</h2>
    {#each m.warnings as w}<p class="warn">{w.code ? `[${w.code}] ` : ''}{w.message}</p>{/each}
    {#each bundle.warnings as w}<p class="warn">{w}</p>{/each}
    {#each m.missing as x}<p class="warn">Missing <b>{x.item}</b>: {x.reason}</p>{/each}
    {#each m.skipped as x}<p class="warn">Skipped <b>{x.item}</b>: {x.reason}</p>{/each}
  {/if}
  {#if unavailable.length}
    <h2>Panels not available for this bundle</h2>
    <ul class="na">{#each unavailable as p}<li><b>{p.title}</b>: {availability(p, bundle).reason}</li>{/each}</ul>
  {/if}
  <NetworkProvenance {bundle} />
  <h2>Provenance</h2>
  <details data-testid="ov-inputs" open>
    <summary>Inputs ({inputs.length})</summary>
    <table class="tbl"><thead><tr><th scope="col">input</th>{#if m.sourceInputs.length}<th scope="col">file</th>{/if}<th scope="col">bytes</th><th scope="col">sha256</th><th scope="col">in bundle</th></tr></thead>
      <tbody>{#each inputs as i}<tr><th scope="row">{i.name}</th>{#if m.sourceInputs.length}<td>{i.stage}</td>{/if}<td>{i.bytes ?? '—'}</td><td><code title={i.sha256}>{i.sha256.slice(0, 16)}…</code></td><td>{i.copied ? i.path : m.network?.byReference && i.name === 'input4' ? 'no (referenced by sha256: the network is stored by reference)' : 'no (recorded by sha256 only)'}</td></tr>{/each}</tbody>
    </table>
  </details>
  {#if facts}
    <details data-testid="ov-metrics">
      <summary>Optimization Results sheet ({facts.metrics.length} rows of the workbook)</summary>
      <table class="tbl"><tbody>{#each facts.metrics as r}<tr><th scope="row">{r.metric}</th><td>{r.value !== null ? r.value : (r.text ?? '—')}</td></tr>{/each}</tbody></table>
    </details>
  {/if}
  <details data-testid="ov-config">
    <summary>Configuration ({configRows.length} settings) · seeds</summary>
    <p class="s">start seed {m.seeds.startSeed}, base seed {m.seeds.baseSeed}, starts {m.seeds.starts.join(', ')}; selected start {m.selectedStart ?? '—'}</p>
    <table class="tbl"><tbody>{#each configRows as [k, v]}<tr><th scope="row">{k}</th><td class="l">{v}</td></tr>{/each}</tbody></table>
  </details>
  <details data-testid="ov-files">
    <summary>Provenance files ({provFiles.length})</summary>
    <table class="tbl"><tbody>{#each provFiles as f}<tr><th scope="row">{f.path}</th><td>{f.bytes} bytes</td></tr>{/each}</tbody></table>
  </details>
  {#if logs.length}
    <details data-testid="ov-logs">
      <summary>Logs ({logs.length})</summary>
      {#if logs.length > 1}<label>Log <select bind:value={logName}>{#each logs as l}<option value={l}>{l.replace('provenance/logs/', '')}</option>{/each}</select></label>{/if}
      <pre class="log">{logText}</pre>
    </details>
  {/if}
  <h2>Sections</h2>
  <div class="secs">
    {#each SECTIONS.filter((s) => s.id !== 'overview' && (s.id !== 'compare' || app.bundles.length > 1)) as s}
      <a href={`#/${s.id}`} class="sec"><b>{s.label}</b><span>{s.hint}</span></a>
    {/each}
  </div>
</section>

<style>
  .ov h1 { font-size: 1.4rem; margin: 0 0 4px; letter-spacing: -0.01em; }
  .lede, .counts { display: flex; flex-wrap: wrap; gap: 4px 28px; margin: 0 0 var(--tov-space-4); font-size: var(--tov-text-sm); }
  .lede div, .counts div { display: flex; gap: 6px; }
  .lede dt, .counts dt { color: var(--tov-ink-2); }
  .lede dd, .counts dd { margin: 0; font-variant-numeric: tabular-nums; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: var(--tov-space-3); margin-bottom: var(--tov-space-4); }
  .tile { background: var(--tov-surface); border: 1px solid var(--tov-border); border-radius: var(--tov-radius); padding: var(--tov-space-3); display: flex; flex-direction: column; gap: 2px; }
  .k { font-size: var(--tov-text-sm); color: var(--tov-ink-2); }
  .v { font-size: 1.6rem; font-weight: 650; font-variant-numeric: tabular-nums; }
  .good { color: var(--tov-ok-ink); } .badv { color: var(--tov-bad-ink); }
  .s { font-size: var(--tov-text-xs); color: var(--tov-ink-2); }
  h2 { font-size: var(--tov-text-md); margin: var(--tov-space-4) 0 var(--tov-space-2); }
  .model { background: var(--tov-surface); border: 1px solid var(--tov-border); border-radius: var(--tov-radius); padding: var(--tov-space-2) var(--tov-space-3); font-size: var(--tov-text-sm); }
  .model p { margin: 4px 0; }
  .tbl { border-collapse: collapse; background: var(--tov-surface); border: 1px solid var(--tov-border); font-size: var(--tov-text-sm); margin: 6px 0; }
  .tbl th, .tbl td { padding: 4px 12px; text-align: left; border-bottom: 1px solid var(--tov-border); vertical-align: top; }
  .tbl td.l { overflow-wrap: anywhere; max-width: 70ch; }
  details { margin: 6px 0; font-size: var(--tov-text-sm); }
  summary { cursor: pointer; font-weight: 600; }
  .log { max-height: 320px; overflow: auto; background: var(--tov-surface-2); padding: 8px; border-radius: 6px; font-size: var(--tov-text-xs); white-space: pre-wrap; }
  .warn { background: var(--tov-warn-bg); color: var(--tov-warn-ink); padding: 6px 10px; border-radius: 6px; margin: 4px 0; font-size: var(--tov-text-sm); }
  .na { font-size: var(--tov-text-sm); color: var(--tov-ink-2); }
  .secs { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: var(--tov-space-2); }
  .sec { display: flex; flex-direction: column; padding: var(--tov-space-3); border: 1px solid var(--tov-border); border-radius: var(--tov-radius); background: var(--tov-surface); text-decoration: none; color: var(--tov-ink); }
  .sec span { font-size: var(--tov-text-xs); color: var(--tov-ink-2); }
  .sec:hover { border-color: var(--tov-accent); }
</style>
