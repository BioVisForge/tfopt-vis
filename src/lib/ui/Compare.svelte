<script lang="ts">
  /**
   * Run comparison A vs B (audit B16): provenance and configuration, metrics and checks, objective by start, weights,
   * fits and knockout effects. Adapted from kinopt-vis src/lib/ui/Compare.svelte (see NOTICE).
   */
  import { Plot, Line, Dot, BarX, RuleX } from '../plot'
  import { app } from './state.svelte'
  import { compareRuns, type Comparison } from '../derive/compare'
  import { sortDeltas } from '../transforms/compare'
  import { deltasCsv, reportHtml } from '../compare/report'
  import { download } from '../export/figure'
  import { fmt, symlogTicks, fineTick } from '../panels/common'
  import { NO_NAMES } from '../model/names'
  import { setNames } from '../plot/context'
  import { loadTargetPoints, type TargetPoint } from '../derive/targets'

  let cmp = $state.raw<Comparison | null>(null)
  const names = $derived(cmp?.names ?? NO_NAMES)
  setNames(() => names)
  let error = $state<string | null>(null)
  let root: HTMLElement | undefined = $state()
  let topN = $state(30)
  const A = $derived(app.byId(app.compareA))
  const B = $derived(app.byId(app.compareB))
  $effect(() => {
    const a = A, b = B
    cmp = null
    error = null
    if (!a || !b || a === b) return
    compareRuns(a, b)
      .then((c) => (cmp = c))
      .catch((e) => (error = (e as Error).message))
  })
  // further open bundles are overlaid on the target fit (phoskintime-vis's extra overlays)
  let others = $state.raw<{ label: string; points: TargetPoint[] }[]>([])
  $effect(() => {
    const extra = app.bundles.filter((x) => x !== A && x !== B)
    Promise.all(extra.map((x) => loadTargetPoints(x))).then((ps) => (others = ps.map((points, i) => ({ label: extra[i].label, points }))))
  })
  const overlay = $derived(others.flatMap((o) => o.points.filter((p) => p.key === target && p.est !== null).sort((x, y) => x.time - y.time).map((p) => ({ time: p.time, value: p.est, run: o.label }))))
  const target = $derived(cmp ? (cmp.fit.find((f) => f.target === app.ctx.target)?.target ?? cmp.fit[0]?.target) : null)
  const fitRows = $derived((cmp?.fit ?? []).filter((f) => f.target === target).sort((x, y) => x.time - y.time))
  const fitLines = $derived([...fitRows.filter((r) => r.a !== null).map((r) => ({ time: r.time, value: r.a, run: 'A estimated' })), ...fitRows.filter((r) => r.b !== null).map((r) => ({ time: r.time, value: r.b, run: 'B estimated' }))])
  const weightPairs = $derived((cmp?.params.pairs ?? []).filter((p) => Number.isFinite(p.a) && Number.isFinite(p.b)))
  const topDeltas = $derived(sortDeltas([...weightPairs]).filter((p) => Number.isFinite(p.delta)).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, topN))
  const ko = $derived((cmp?.knockouts ?? []).filter((k) => k.a !== null && k.b !== null).map((k) => ({ ...k, label: `${k.target} ← ${k.tf}` })))
  const lim = (xs: number[]) => {
    const v = xs.filter(Number.isFinite)
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]
  }
  const wl = $derived(lim(weightPairs.flatMap((p) => [p.a, p.b])))
  const kl = $derived(lim(ko.flatMap((k) => [k.a!, k.b!])))
  function swap() {
    const x = app.compareA
    app.compareA = app.compareB
    app.compareB = x
  }
  function downloadCsv() {
    if (cmp) download(`compare_${cmp.a.bundleId.slice(5, 13)}_vs_${cmp.b.bundleId.slice(5, 13)}.csv`, new Blob([deltasCsv(cmp)], { type: 'text/csv' }))
  }
  function downloadReport() {
    if (cmp && root) download(`compare_${cmp.a.bundleId.slice(5, 13)}_vs_${cmp.b.bundleId.slice(5, 13)}.html`, new Blob([reportHtml(cmp, root)], { type: 'text/html' }))
  }
</script>

<section class="cmp" bind:this={root} aria-labelledby="cmp-title">
  <header class="sh">
    <h1 id="cmp-title">Compare runs</h1>
    {#if app.bundles.length < 2}
      <p data-testid="compare-need-two">Open at least two bundles to compare runs (for example the same inputs with prediction_transform “clip” and “none”, two loss types, or two seeds).</p>
    {:else}
      <label>A <select value={app.compareA} onchange={(e) => (app.compareA = e.currentTarget.value)} data-testid="compare-a">{#each app.bundles as b}<option value={b.meta.bundleId}>{b.label}</option>{/each}</select></label>
      <button onclick={swap} aria-label="Swap A and B">⇄</button>
      <label>B <select value={app.compareB} onchange={(e) => (app.compareB = e.currentTarget.value)} data-testid="compare-b">{#each app.bundles as b}<option value={b.meta.bundleId}>{b.label}</option>{/each}</select></label>
      <button onclick={downloadCsv} disabled={!cmp} data-testid="compare-csv">Deltas (CSV)</button>
      <button onclick={downloadReport} disabled={!cmp} data-testid="compare-report">Report (HTML)</button>
    {/if}
  </header>
  {#if error}<p class="err">{error}</p>{/if}
  {#if A && B && A === B}<p>Choose two different bundles.</p>{/if}
  {#if cmp}
    <div data-testid="compare-ready">
      {#if !cmp.a.verified || !cmp.b.verified}<p class="err">A compared bundle is UNVERIFIED; the downloads say so.</p>{/if}
      {#each cmp.warnings as w}<p class="warn" data-testid="compare-warning">{w}</p>{/each}
      <section class="box">
        <h3>Runs</h3>
        <table class="tbl" data-testid="compare-runs">
          <thead><tr><th></th><th scope="col">A</th><th scope="col">B</th></tr></thead>
          <tbody>
            <tr><th scope="row">bundle</th><td>{cmp.a.label} <code>{cmp.a.bundleId}</code></td><td>{cmp.b.label} <code>{cmp.b.bundleId}</code></td></tr>
            <tr><th scope="row">TFOpt</th><td>{cmp.a.tfopt}</td><td>{cmp.b.tfopt}</td></tr>
            <tr><th scope="row">prediction transform</th><td>{cmp.a.transform}</td><td>{cmp.b.transform}</td></tr>
            <tr><th scope="row">method / starts / loss</th><td>{cmp.a.method} / {cmp.a.nStarts} / {cmp.a.loss}</td><td>{cmp.b.method} / {cmp.b.nStarts} / {cmp.b.loss}</td></tr>
            <tr><th scope="row">selected start</th><td>{cmp.a.selectedStart}</td><td>{cmp.b.selectedStart}</td></tr>
            {#each cmp.checks as c}<tr><th scope="row">{c.check}</th><td>{c.a}</td><td>{c.b}</td></tr>{/each}
            <tr><th scope="row">weights paired</th><td colspan="2">{cmp.params.mode}: {cmp.params.reason}{cmp.params.onlyA.length || cmp.params.onlyB.length ? ` Only in A: ${names.text(cmp.params.onlyA.join(', ')) || 'none'}; only in B: ${names.text(cmp.params.onlyB.join(', ')) || 'none'}.` : ''}</td></tr>
          </tbody>
        </table>
        <h4>Configuration differences ({cmp.configDiff.length})</h4>
        {#if cmp.configDiff.length}<table class="tbl" data-testid="compare-config"><tbody>{#each cmp.configDiff as d}<tr><th scope="row">{d.key}</th><td>{d.a}</td><td>{d.b}</td></tr>{/each}</tbody></table>{:else}<p>None{cmp.sameConfig ? '' : ' (config_sha256 differs: it also covers the folders of paths, which are not compared here)'}.</p>{/if}
      </section>
      <section class="box">
        <h3>Metrics (workbook Optimization Results)</h3>
        <table class="tbl"><thead><tr><th scope="col">metric</th><th scope="col">A</th><th scope="col">B</th><th scope="col">B − A</th></tr></thead>
          <tbody>{#each cmp.metrics as m}<tr><th scope="row">{m.metric}</th><td>{fmt(m.a ?? NaN, 5)}</td><td>{fmt(m.b ?? NaN, 5)}</td><td>{fmt(m.delta ?? NaN, 4)}</td></tr>{/each}</tbody>
        </table>
      </section>
      <section class="box">
        <h3>Objective by start</h3>
        <div data-figure="objectives">
          <Plot height={220} grid inset={10} x={{ type: 'band', label: '', domain: ['A', 'B'] }} y={{ label: 'Final objective', tickFormat: fineTick(cmp.objectives.map((o) => o.objective)) }} color={{ scheme: { accepted: '#009E73', 'not accepted': '#D55E00' }, legend: true }}>
            <Dot data={cmp.objectives} x="run" y="objective" fill={(d: any) => (d.accepted ? 'accepted' : 'not accepted')} r={(d: any) => (d.selected ? 7 : 4)} />
          </Plot>
        </div>
      </section>
      <section class="box">
        <h3>Weights: A vs B</h3>
        <div class="two" data-figure="weights">
          <Plot height={300} grid inset={8} aspectRatio={1} x={{ label: 'A', domain: wl }} y={{ label: 'B', domain: wl }} color={{ scheme: { alpha: '#0072B2', beta: '#009E73' }, legend: true }}>
            <Line data={[{ x: wl[0], y: wl[0] }, { x: wl[1], y: wl[1] }]} x="x" y="y" stroke="#999" />
            <Dot data={weightPairs} x="a" y="b" fill="group" r={4} />
          </Plot>
          <div>
            <label>Largest changes <input type="number" min="5" max="500" bind:value={topN} style="width:5em" /></label>
            <Plot height={Math.max(140, 18 * topDeltas.length + 50)} grid x={{ label: 'B − A' }} y={{ type: 'band', label: '', domain: topDeltas.map((p) => p.name) }}>
              <BarX data={topDeltas} x="delta" y="name" fill={(d: any) => (d.delta >= 0 ? '#0072B2' : '#D55E00')} />
              <RuleX data={[0]} stroke="var(--tov-ink)" />
            </Plot>
          </div>
        </div>
      </section>
      <section class="box">
        <h3>Fit of a target mRNA: A vs B ({names.label(fitRows[0]?.target ?? '—')})</h3>
        <div data-figure="fit">
          <Plot height={240} grid x={{ type: 'symlog', ticks: symlogTicks(Math.max(1, ...fitRows.map((r) => r.time))), label: 'Time (min), symlog' }} y={{ label: 'Level' }} color={{ scheme: { 'A estimated': '#0072B2', 'B estimated': '#D55E00', observed: '#1d2330', ...Object.fromEntries(others.map((o, i) => [o.label, ['#009E73', '#CC79A7', '#56B4E9', '#E69F00', '#999999'][i % 5]])) }, legend: true }}>
            <Line data={overlay} x="time" y="value" z="run" stroke="run" strokeWidth={1.2} strokeDasharray="2 2" />
            <Line data={fitLines} x="time" y="value" z="run" stroke="run" strokeWidth={2} />
            <Dot data={fitRows.filter((r) => r.observed !== null).map((r) => ({ time: r.time, value: r.observed, run: 'observed' }))} x="time" y="value" fill="run" symbol="square" r={3} />
          </Plot>
        </div>
        <p class="hint">Choose the target mRNA in any section’s context bar.{others.length ? ` Dotted: ${others.length} further open bundle(s).` : ''}{cmp.targetsOnlyA.length || cmp.targetsOnlyB.length ? ` Targets only in A: ${names.text(cmp.targetsOnlyA.join(', ')) || 'none'}; only in B: ${names.text(cmp.targetsOnlyB.join(', ')) || 'none'}.` : ''}</p>
      </section>
      <section class="box">
        <h3>Knockout effects: A vs B</h3>
        <div data-figure="knockouts">
          <Plot height={300} grid inset={8} aspectRatio={1} x={{ label: 'ΔAUC in A', domain: kl }} y={{ label: 'ΔAUC in B', domain: kl }}>
            <Line data={[{ x: kl[0], y: kl[0] }, { x: kl[1], y: kl[1] }]} x="x" y="y" stroke="#999" />
            <RuleX data={[0]} stroke="#ddd" />
            <Dot data={ko} x="a" y="b" fill={(d: any) => (Math.sign(d.a) !== Math.sign(d.b) ? '#D55E00' : '#0072B2')} r={4} />
          </Plot>
        </div>
        <p class="hint">ΔAUC = baseline − knockout (positive: the TF raises the target). Orange: the edge changes sign between runs.</p>
      </section>
    </div>
  {/if}
</section>

<style>
  .warn { background: var(--tov-warn-bg); color: var(--tov-warn-ink); border-left: 3px solid var(--tov-warn-border); padding: 6px 10px; margin: 4px 0; font-size: var(--tov-text-sm); }
  .sh { display: flex; gap: var(--tov-space-3); align-items: center; flex-wrap: wrap; margin-bottom: var(--tov-space-3); }
  h1 { font-size: 1.35rem; margin: 0; }
  h3 { font-size: var(--tov-text-md); margin: var(--tov-space-4) 0 var(--tov-space-2); }
  h4 { font-size: var(--tov-text-sm); margin: var(--tov-space-3) 0 4px; }
  .box { background: var(--tov-surface); border: 1px solid var(--tov-border); border-radius: var(--tov-radius); padding: var(--tov-space-2) var(--tov-space-4); margin-bottom: var(--tov-space-3); }
  .tbl { border-collapse: collapse; font-size: var(--tov-text-sm); }
  .tbl th, .tbl td { padding: 3px 10px; text-align: left; border-bottom: 1px solid var(--tov-border); overflow-wrap: anywhere; }
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .hint { font-size: var(--tov-text-xs); color: var(--tov-ink-2); }
  .err { color: var(--tov-bad-ink); }
</style>
