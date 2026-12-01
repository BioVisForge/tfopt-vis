<script lang="ts">
  import { setPlotDefaults } from 'svelteplot'
  import { app } from './lib/ui/state.svelte'
  import Opener from './lib/ui/Opener.svelte'
  import TopBar from './lib/ui/TopBar.svelte'
  import Sidebar from './lib/ui/Sidebar.svelte'
  import Inspector from './lib/ui/Inspector.svelte'
  import ContextBar from './lib/ui/ContextBar.svelte'
  import CommandPalette from './lib/ui/CommandPalette.svelte'
  import Overview from './lib/ui/Overview.svelte'
  import SectionView from './lib/ui/SectionView.svelte'
  import Help from './lib/ui/Help.svelte'
  import Compare from './lib/ui/Compare.svelte'
  import WhatIf from './lib/ui/WhatIf.svelte'
  import ExportDialog from './lib/export/ExportDialog.svelte'
  import { okabeIto } from './lib/ui/palette'
  import { contextOptions } from './lib/panels/common'

  // App shell adapted from phoskintime-vis src/App.svelte (see NOTICE).
  setPlotDefaults({ categoricalColorScheme: okabeIto, colorScheme: 'viridis' })
  let opener: ReturnType<typeof Opener> | undefined = $state()
  let helpOpen = $state(false)

  $effect(() => {
    document.documentElement.dataset.theme = app.theme
    document.documentElement.dataset.density = app.density
  })
  // global context options from the active bundle's weights
  let ctxOpts = $state.raw<{ targets: string[]; tfs: string[] }>({ targets: [], tfs: [] })
  $effect(() => {
    const b = app.active
    if (!b) {
      ctxOpts = { targets: [], tfs: [] }
      return
    }
    contextOptions(b).then((o) => {
      ctxOpts = o
      // one default for the context bar and every panel: the first target mRNA and the first TF
      if (!o.targets.includes(app.ctx.target ?? '') && o.targets[0]) app.setCtx('target', o.targets[0])
      if (!o.tfs.includes(app.ctx.tf ?? '') && o.tfs[0]) app.setCtx('tf', o.tfs[0])
    })
  })
  function onkeydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      // toggle by what is on screen
      if (document.querySelector('dialog[data-testid=palette]')?.hasAttribute('open')) app.closePalette()
      else app.openPalette()
    } else if (e.key === '?' && !(e.target as HTMLElement)?.closest('input, textarea, select')) helpOpen = true
  }
  $effect(() => {
    if (!app.toast) return
    const t = setTimeout(() => (app.toast = null), 4000)
    return () => clearTimeout(t)
  })
  const section = $derived(app.route.section)
  const noContext = $derived(section === 'overview' || section === 'compare')
</script>

<svelte:window {onkeydown} />
<div
  class="shell"
  class:no-side={!app.sidebarOpen}
  class:no-insp={!app.inspectorOpen || !app.bundles.length}
  role="presentation"
  ondragover={(e) => e.preventDefault()}
  ondrop={(e) => opener?.drop(e)}>
  <TopBar onopen={(k) => opener?.pick(k)} onhelp={() => (helpOpen = true)} />
  {#if app.bundles.length}<Sidebar />{/if}
  <main id="main" tabindex="-1">
    {#if app.active && !app.active.verified}
      <div class="unverified" role="alert" data-testid="unverified-banner">
        <strong>Unverified bundle.</strong> “{app.active.label}” failed {app.active.problems.length} integrity check(s) and was opened on request. Its data may not be what TFOpt wrote; every export is marked UNVERIFIED. Details in the inspector.
      </div>
    {/if}
    <Opener bind:this={opener} showZone={!app.bundles.length} />
    {#if app.active}
      {#if !noContext}<ContextBar targets={ctxOpts.targets} tfs={ctxOpts.tfs} />{/if}
      {#if section === 'overview'}
        <Overview bundle={app.active} />
      {:else if section === 'compare'}
        <Compare />
      {:else if section === 'whatif'}
        {#key app.active.meta.bundleId}<WhatIf />{/key}
      {:else}
        {#key app.active.meta.bundleId}<SectionView bundle={app.active} />{/key}
      {/if}
    {/if}
  </main>
  {#if app.bundles.length}<Inspector />{/if}
</div>
<CommandPalette targets={ctxOpts.targets} tfs={ctxOpts.tfs} onopen={(k) => opener?.pick(k)} />
<ExportDialog />
<Help bind:open={helpOpen} />
{#if app.toast}<div class="toast" role="status" aria-live="polite">{app.toast}</div>{/if}

<style>
  .shell { display: grid; grid-template-columns: auto 1fr auto; grid-template-rows: auto 1fr; grid-template-areas: 'top top top' 'side main insp'; height: 100vh; }
  main { grid-area: main; overflow-y: auto; padding: var(--tov-space-4) var(--tov-space-5) 60px; min-width: 0; }
  .unverified { position: sticky; top: calc(-1 * var(--tov-space-4)); z-index: 20; background: var(--tov-bad-bg); color: var(--tov-bad-ink); border: 2px solid var(--tov-bad-ink); border-radius: 8px; padding: 8px 12px; margin-bottom: var(--tov-space-3); font-size: var(--tov-text-sm); }
  .toast { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); background: var(--tov-ink); color: var(--tov-surface); padding: 8px 16px; border-radius: 8px; font-size: var(--tov-text-sm); box-shadow: var(--tov-shadow-pop); z-index: 60; max-width: 80vw; }
</style>
