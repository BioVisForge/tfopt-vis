<script lang="ts">
  import { tick } from 'svelte'
  import type { LoadedBundle } from '../model/bundle'
  import { app, SECTIONS } from './state.svelte'
  import { PANELS } from '../panels/registry'
  import PanelCard from '../panels/PanelCard.svelte'
  import { openExport } from '../export/actions'

  let { bundle }: { bundle: LoadedBundle } = $props()
  const section = $derived(SECTIONS.find((s) => s.id === app.route.section)!)
  const panels = $derived(
    PANELS.filter((p) => p.topic === app.route.section && (!app.route.params.only || p.id === app.route.params.only)),
  )
  // deep link: scroll the requested panel into view
  $effect(() => {
    const id = app.route.panel
    if (!id) return
    tick().then(() => document.getElementById(`panel-${id}`)?.scrollIntoView({ block: 'start' }))
  })
</script>

<header class="sh">
  <h1>{section.label}</h1>
  <p>{section.hint}</p>
  <button onclick={() => openExport(panels.map((p) => p.id))} disabled={!panels.length}>Export section…</button>
</header>
{#if section.id === 'weights' && bundle.meta.weightSigns}
  <p class="signs" data-testid="weight-signs"><b>What the signs mean</b> (as TFOpt records it). {bundle.meta.weightSigns.alpha}. {bundle.meta.weightSigns.beta}.</p>
{/if}
{#if !panels.length}
  <p class="empty" data-testid="section-empty">No panels in this section yet.</p>
{/if}
{#each panels as def (def.id + bundle.meta.bundleId)}<PanelCard {def} {bundle} />{/each}

<style>
  .sh { display: flex; align-items: baseline; gap: var(--tov-space-3); flex-wrap: wrap; margin-bottom: var(--tov-space-3); }
  h1 { font-size: 1.35rem; margin: 0; letter-spacing: -0.01em; }
  .sh p { margin: 0; color: var(--tov-ink-2); font-size: var(--tov-text-sm); flex: 1; }
  .signs { font-size: var(--tov-text-sm); color: var(--tov-ink-2); max-width: 110ch; margin: 0 0 var(--tov-space-3); }
  .empty { color: var(--tov-ink-2); }
</style>
