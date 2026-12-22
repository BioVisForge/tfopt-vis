<script lang="ts">
  import { app } from './state.svelte'
  import { NO_NAMES } from '../model/names'

  /**
   * Global target mRNA / TF selector: drives every dependent panel and the URL hash.
   * Adapted from kinopt-vis src/lib/ui/ContextBar.svelte (site / kinase → target mRNA / TF; see NOTICE).
   */
  let { targets, tfs }: { targets: string[]; tfs: string[] } = $props()
  const names = $derived(app.active?.names ?? NO_NAMES)
  let query = $state('')
  let open = $state(false)
  let active = $state(0)
  const matches = $derived((query ? targets.filter((s) => names.full(s).toLowerCase().includes(query.toLowerCase())) : targets).slice(0, 80))
  const current = $derived(targets.find((s) => s === app.ctx.target) ?? targets[0])
  function choose(s: string) {
    app.setCtx('target', s)
    query = ''
    open = false
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      open = true
      active = Math.min(matches.length - 1, active + 1)
      e.preventDefault()
    } else if (e.key === 'ArrowUp') {
      active = Math.max(0, active - 1)
      e.preventDefault()
    } else if (e.key === 'Enter' && matches[active]) {
      choose(matches[active])
      e.preventDefault()
    } else if (e.key === 'Escape') open = false
  }
  const optId = (s: string) => `ctx-opt-${s.replace(/[^A-Za-z0-9_-]/g, '_')}`
</script>

<div class="ctx" role="group" aria-label="Global context">
  <div class="combo">
    <label for="ctx-target">Target mRNA</label>
    <input id="ctx-target" type="search" role="combobox" aria-expanded={open} aria-controls="ctx-target-list" aria-autocomplete="list" autocomplete="off" disabled={!targets.length} placeholder={names.label(current ?? '')} bind:value={query} onfocus={() => (open = true)} onblur={() => setTimeout(() => (open = false), 150)} oninput={() => { open = true; active = 0 }} onkeydown={onkey} data-testid="ctx-target" aria-activedescendant={open && matches[active] ? optId(matches[active]) : undefined} />
    {#if open && matches.length}
      <ul id="ctx-target-list" role="listbox" aria-label="Target mRNAs">
        {#each matches as s, i}
          <li id={optId(s)} role="option" aria-selected={i === active} class:sel={i === active} onmousedown={() => choose(s)} onkeydown={() => {}}>{names.full(s)}</li>
        {/each}
      </ul>
    {/if}
    <span class="current" data-testid="ctx-current">{names.full(current ?? '')}</span>
  </div>
  <label>TF <select value={app.ctx.tf ?? tfs[0] ?? ''} onchange={(e) => app.setCtx('tf', e.currentTarget.value || null)} data-testid="ctx-tf" disabled={!tfs.length}>{#each tfs as k}<option value={k}>{names.full(k)}</option>{/each}</select></label>
</div>

<style>
  .ctx { display: flex; gap: var(--tov-space-4); align-items: center; flex-wrap: wrap; padding: var(--tov-space-2) 0 var(--tov-space-3); font-size: var(--tov-text-sm); }
  .ctx label { color: var(--tov-ink-2); display: inline-flex; gap: 6px; align-items: center; }
  .combo { position: relative; display: inline-flex; gap: 6px; align-items: center; }
  .combo input { width: 14em; }
  .current { font-weight: 600; }
  ul { position: absolute; top: 100%; left: 2.5em; z-index: 35; list-style: none; margin: 2px 0 0; padding: 4px; max-height: 300px; overflow: auto; background: var(--tov-surface); border: 1px solid var(--tov-border-strong); border-radius: 8px; box-shadow: var(--tov-shadow-pop); min-width: 14em; }
  li { padding: 4px 8px; border-radius: 4px; cursor: pointer; }
  li.sel, li:hover { background: var(--tov-accent-soft); }
</style>
