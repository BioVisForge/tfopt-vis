<script lang="ts">
  import { app, SECTIONS } from './state.svelte'
  import { PANELS } from '../panels/registry'
  import { availability } from '../panels/availability'

  const b = $derived(app.active)
  const counts = $derived.by(() => {
    const out: Record<string, { ok: number; all: number }> = {}
    if (!b) return out
    for (const p of PANELS) {
      const c = (out[p.topic] ??= { ok: 0, all: 0 })
      c.all++
      if (availability(p, b).ok) c.ok++
    }
    return out
  })
</script>

<nav id="sidebar" class="side" class:collapsed={!app.sidebarOpen} aria-label="Sections">
  <ul>
    {#each SECTIONS as s}
      {#if s.id !== 'compare' || app.bundles.length > 1}
        <li>
          <a href={`#/${s.id}`} class:current={app.route.section === s.id} aria-current={app.route.section === s.id ? 'page' : undefined} data-testid={`nav-${s.id}`} title={s.hint}>
            <span class="label">{s.label}</span>
            {#if counts[s.id]}<span class="count" aria-label={`${counts[s.id].ok} of ${counts[s.id].all} panels available`}>{counts[s.id].ok}/{counts[s.id].all}</span>{/if}
          </a>
        </li>
      {/if}
    {/each}
  </ul>
</nav>

<style>
  .side { grid-area: side; background: var(--tov-surface); border-right: 1px solid var(--tov-border); padding: var(--tov-space-3) var(--tov-space-2); overflow-y: auto; width: 236px; }
  .side.collapsed { width: 0; padding: 0; border: none; overflow: hidden; }
  .side.collapsed .label, .side.collapsed .count { display: none; }
  ul { list-style: none; margin: 0; padding: 0; }
  a { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 6px; color: var(--tov-ink); text-decoration: none; font-size: var(--tov-text-sm); }
  a:hover { background: var(--tov-surface-2); }
  a.current { background: var(--tov-accent-soft); font-weight: 600; }
  .count { margin-left: auto; font-size: var(--tov-text-xs); color: var(--tov-ink-2); font-variant-numeric: tabular-nums; }
</style>
