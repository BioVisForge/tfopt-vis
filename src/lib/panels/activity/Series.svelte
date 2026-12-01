<script lang="ts">
  /**
   * The components of the selected TF's activity (audit B5): series X (TF-level, labelled with its source) and S (sites)
   * on the RNA grid (resim/tf_series), or their β-weighted terms with A_i(t) as their sum. Adapted from kinopt-vis
   * activity/Series.
   */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, RuleY } from '../../plot'
  import type { PanelProps } from '../types'
  import { current, symlogTicks, fmt } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import { loadResim, type ResimBundle } from '../../resim/load'
  import { activityPoints, componentPoints } from '../../derive/activity-series'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let rb = $state.raw<ResimBundle | null>(null)
  let error = $state<string | null>(null)
  let scale = $state(ps.get<'symlog' | 'linear'>('scale', 'symlog'))
  let show = $state(ps.get<'term' | 'series'>('show', 'term'))
  $effect(() => ps.set('scale', scale))
  $effect(() => ps.set('show', show))
  $effect(() => {
    loadResim(bundle).then(
      (x) => (rb = x),
      (e) => (error = String(e?.message ?? e)),
    )
  })
  const tfs = $derived(rb ? [...rb.model.tfs.keys()].sort() : [])
  const k = $derived(current(tfs, app.ctx.tf))
  const tfState = $derived(rb?.model.tfs.get(k) ?? null)
  const comps = $derived(rb && tfState ? componentPoints(tfState, rb.input.time, rb.input.series, rb.sources) : [])
  const act = $derived(rb && tfState ? activityPoints(tfState, rb.input.time) : [])
  const labelOf = (c: { label: string; beta: number }) => `${c.label}, β = ${fmt(c.beta, 3)}`
  const lines = $derived(comps.map((c) => ({ ...c, key: show === 'term' ? `β·${labelOf(c)}` : labelOf(c), y: show === 'term' ? c.term : c.series })))
  const actLine = $derived(act.map((a) => ({ ...a, key: 'A_i(t) = Σ terms' })))
  const tmax = $derived(Math.max(1, ...(rb?.input.time ?? [1])))
  const x = $derived(scale === 'symlog' ? { type: 'symlog', ticks: symlogTicks(tmax), label: 'Time (min), symlog' } : { label: 'Time (min)' })
  $effect(() => {
    const byC = new Map<string, (typeof comps)[number][]>()
    for (const c of comps) (byC.get(c.label) ?? byC.set(c.label, []).get(c.label)!).push(c)
    report.rows = comps.map((c, i) => ({ tf: c.tf, component: c.component, label: c.label, source: c.source, beta: c.beta, time: c.time, series: c.series, term: c.term, activity: act[i % Math.max(1, act.length)]?.activity ?? null }))
    const noSeries = [...byC.entries()].filter(([, v]) => v.every((p) => p.series === null)).map(([l]) => l)
    report.notes = [
      `Components of ${k}: A_i(t) = β_i0·X_i(t) + Σ_s β_is·S_is(t). X is the TF-level series (the Beta sheet’s Source: the input1 protein row, else the input3 mRNA, logged); S are the TF’s own input1 sites, all on the RNA grid (resim/tf_series). ${show === 'term' ? 'Shown: the β-weighted terms and their sum A_i(t) (black, dashed).' : 'Shown: the series as the model used them (before β).'}`,
      ...(noSeries.length ? [`Without a series (not drawn): ${noSeries.join(', ')}.`] : []),
      ...(tfState && !tfState.complete ? [`A component with β ≠ 0 has no series, so A_i(t) of ${k} is missing.`] : []),
      ...(rb?.notes ?? []),
    ]
  })
</script>

{#if error}<p class="err">Could not load the model: {error}</p>{:else if !rb}<Loading />{:else}
  <div class="ctl">
    <label>Show <select bind:value={show}><option value="term">β·series and A_i(t)</option><option value="series">raw series</option></select></label>
    <label>Time axis <select bind:value={scale}><option value="symlog">symlog</option><option value="linear">linear</option></select></label>
  </div>
  <Plot height={260} grid {x} y={{ label: show === 'term' ? `β·series of ${k}` : `Series of ${k}` }} color={{ legend: true }}>
    <RuleY data={[0]} stroke="var(--tov-ink-2)" />
    <Line data={lines} x="time" y="y" z="key" stroke="key" />
    <Dot data={lines.filter((r) => r.y !== null)} x="time" y="y" fill="key" r={2.5} />
    {#if show === 'term'}
      <Line data={actLine} x="time" y="activity" stroke="var(--tov-ink)" strokeWidth={2} strokeDasharray="5 3" />
    {/if}
  </Plot>
{/if}
<style>
  .ctl { display: flex; gap: 12px; flex-wrap: wrap; }
  .err { color: var(--tov-bad-ink); }
</style>
