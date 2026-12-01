<!-- TikZ options of the export dialog: computed values as defaults, every one overridable, with a live preview. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { renderOffscreen, type ExportTarget } from './render'
  import type { ExportSettings } from './settings'
  import { TARGETS, resolveOptions, fonts, type TikzOptions } from '../tikz/options'
  import { modelsFrom, parseSettings } from '../tikz/zip'
  import { layoutFigure } from '../tikz/layout'
  import { previewSvg } from '../tikz/preview'
  import { COLORMAPS } from '../tikz/colormaps'
  import type { PlotModel } from '../tikz/model'

  let { options = $bindable(), target, settings }: { options: Partial<TikzOptions>; target: ExportTarget | null; settings: ExportSettings } = $props()
  let models = $state.raw<PlotModel[] | null>(null)
  let message = $state('')
  let pasted = $state('')

  $effect(() => {
    const t = target
    if (!t) return
    const s = untrack(() => $state.snapshot(settings)) as ExportSettings
    let cancelled = false
    models = null
    message = 'Preparing the preview…'
    renderOffscreen(t, s)
      .then((r) => {
        try {
          if (cancelled) return
          models = modelsFrom(t, r)
          message = ''
        } finally {
          r.destroy()
        }
      })
      .catch((e) => (message = (e as Error).message))
    return () => (cancelled = true)
  })

  const o = $derived(resolveOptions(target?.tikz, options))
  const f = $derived(fonts(o))
  const layout = $derived(models ? layoutFigure(models, o, target?.tikz, target?.title) : null)
  const svg = $derived(models && layout ? previewSvg(models, layout) : '')

  function set<K extends keyof TikzOptions>(k: K, v: TikzOptions[K] | undefined) {
    const next = { ...options }
    if (v === undefined) delete next[k]
    else next[k] = v
    options = next
  }
  const numberOr = (v: string) => (v === '' ? undefined : Number(v))
  function reproduce() {
    const v = parseSettings(pasted)
    if (v) {
      options = v
      message = ''
    } else message = 'No tfopt-vis TikZ settings found in the pasted text.'
  }
  const sizes = [
    ['titlePt', 'Title', 'title'],
    ['labelPt', 'Axis labels', 'label'],
    ['tickPt', 'Tick labels', 'tick'],
    ['legendPt', 'Legend', 'legend'],
  ] as const
</script>

<fieldset data-testid="tikz-settings">
  <legend>TikZ / PGFPlots</legend>
  <p class="hint">The figure’s size and fonts are set here; the Size and Typography sections above apply to the other formats.</p>
  <div class="row">
    <label>Target
      <select value={o.target} onchange={(e) => set('target', e.currentTarget.value as TikzOptions['target'])} data-testid="tikz-target">
        {#each Object.entries(TARGETS) as [k, t]}<option value={k}>{t.label}</option>{/each}
      </select>
    </label>
    {#if o.target === 'custom'}
      <label>Width (mm) <input type="number" min="40" max="600" value={o.customWidth} onchange={(e) => set('customWidth', numberOr(e.currentTarget.value))} /></label>
      <label>Height (mm) <input type="number" min="30" max="600" value={o.customHeight} onchange={(e) => set('customHeight', numberOr(e.currentTarget.value))} /></label>
    {/if}
    <label>Orientation
      <select value={o.orientation} onchange={(e) => set('orientation', e.currentTarget.value as TikzOptions['orientation'])} data-testid="tikz-orientation">
        <option value="auto">automatic{layout ? ` (${layout.orientation})` : ''}</option><option value="portrait">portrait</option><option value="landscape">landscape</option>
      </select>
    </label>
    <label>Base size
      <select value={String(o.basePt)} onchange={(e) => set('basePt', Number(e.currentTarget.value) as TikzOptions['basePt'])} data-testid="tikz-base">
        {#each [8, 9, 10, 11] as p}<option value={String(p)}>{p} pt</option>{/each}
      </select>
    </label>
    <label class="radio"><input type="checkbox" checked={o.title} onchange={(e) => set('title', e.currentTarget.checked)} /> Title in the figure</label>
  </div>
  <div class="row">
    {#each sizes as [key, label, k]}
      <label>{label} (pt) <input type="number" min="6" max="20" step="0.5" value={options[key] ?? ''} placeholder={String(f[k])} onchange={(e) => set(key, numberOr(e.currentTarget.value))} data-testid={`tikz-${key}`} /></label>
    {/each}
  </div>
  <div class="row">
    <label>Legend
      <select value={o.legend} onchange={(e) => set('legend', e.currentTarget.value as TikzOptions['legend'])} data-testid="tikz-legend">
        <option value="auto">automatic{layout && layout.legend.position !== 'none' ? ` (${layout.legend.position})` : ''}</option><option value="inside">inside</option><option value="top">above</option><option value="bottom">below</option><option value="right">right</option>
      </select>
    </label>
    <label>X ticks <input type="number" min="2" max="20" value={options.xTicks ?? ''} placeholder={String(layout?.panels[0]?.x.ticks.length ?? 'auto')} onchange={(e) => set('xTicks', numberOr(e.currentTarget.value))} /></label>
    <label>Y ticks <input type="number" min="2" max="20" value={options.yTicks ?? ''} placeholder={String(layout?.panels[0]?.y.ticks.length ?? 'auto')} onchange={(e) => set('yTicks', numberOr(e.currentTarget.value))} /></label>
    <label>X label angle
      <select value={o.xRotate === null ? '' : String(o.xRotate)} onchange={(e) => set('xRotate', numberOr(e.currentTarget.value))} data-testid="tikz-rotate">
        <option value="">automatic{layout ? ` (${layout.panels[0]?.x.rotate}°)` : ''}</option><option value="0">0°</option><option value="45">45°</option><option value="90">90°</option>
      </select>
    </label>
    <label>Colour map
      <select value={o.colormap} onchange={(e) => set('colormap', e.currentTarget.value as TikzOptions['colormap'])} data-testid="tikz-colormap">
        <option value="auto">automatic{layout?.colorbar ? ` (${layout.colormap})` : ''}</option>
        {#each Object.keys(COLORMAPS) as c}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <label>Colour bar
      <select value={o.colorbar} onchange={(e) => set('colorbar', e.currentTarget.value as TikzOptions['colorbar'])}>
        <option value="auto">automatic</option><option value="right">right</option><option value="bottom">below</option>
      </select>
    </label>
    <label>Cell labels
      <select value={o.cellLabels} onchange={(e) => set('cellLabels', e.currentTarget.value as TikzOptions['cellLabels'])}>
        <option value="auto">when they fit</option><option value="never">never</option>
      </select>
    </label>
  </div>
  <div class="row">
    <label class="grow">Reproduce an export <input type="text" placeholder="paste the .tex settings line" bind:value={pasted} data-testid="tikz-paste" /></label>
    <button type="button" onclick={reproduce} disabled={!pasted}>Apply</button>
    <button type="button" onclick={() => (options = {})} data-testid="tikz-reset">Panel defaults</button>
  </div>
  {#if !target}<p class="hint">These settings apply to every panel on top of its own preset; the preview shows single panels only.</p>{/if}
  {#if message}<p class="hint" role="status">{message}</p>{/if}
  {#if layout}
    <p class="hint" data-testid="tikz-size">{layout.width.toFixed(0)} × {layout.height.toFixed(0)} mm, {layout.orientation}. Preview of the layout (LaTeX is not run in the browser).</p>
    <!-- built by previewSvg from escaped text and numbers only -->
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    <div class="preview" data-testid="tikz-preview">{@html svg}</div>
    {#if layout.notes.length}<ul class="hint">{#each layout.notes.slice(0, 6) as n}<li>{n}</li>{/each}{#if layout.notes.length > 6}<li>… and {layout.notes.length - 6} more (in the caption file)</li>{/if}</ul>{/if}
  {/if}
</fieldset>

<style>
  fieldset { border: 1px solid var(--tov-border); border-radius: 8px; margin: 0 0 10px; padding: 8px 12px; min-width: 0; }
  legend { font-size: var(--tov-text-sm); font-weight: 600; padding: 0 4px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; font-size: var(--tov-text-sm); margin-bottom: 6px; }
  .row label { display: inline-flex; gap: 6px; align-items: center; }
  .grow { flex: 1; }
  .grow input { flex: 1; min-width: 8em; }
  input[type='number'] { width: 4.5em; }
  .hint { font-size: var(--tov-text-xs); color: var(--tov-ink-2); margin: 6px 0 0; }
  .preview { background: #fff; border: 1px solid var(--tov-border); border-radius: 6px; padding: 6px; max-height: 360px; overflow: auto; }
  .preview :global(svg) { max-width: 100%; height: auto; display: block; margin: 0 auto; }
</style>
