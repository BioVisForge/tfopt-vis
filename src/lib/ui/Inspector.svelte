<script lang="ts">
  import { app } from './state.svelte'
  import { PANELS } from '../panels/registry'

  /** Adapted from phoskintime-vis src/lib/ui/Inspector.svelte (see NOTICE). */
  const b = $derived(app.active)
  const m = $derived(b?.meta)
  const panel = $derived(PANELS.find((p) => p.id === app.focusPanel) ?? null)
  const bad = $derived(b ? b.checks.filter((c) => !c.ok) : [])
</script>

<aside id="inspector" class="insp" class:closed={!app.inspectorOpen} aria-label="Inspector">
  {#if b && m}
    <section data-testid="bundle-header">
      <h2>Run</h2>
      <p class="badge" class:ok={b.verified} class:bad={!b.verified} data-testid="verify-badge" data-state={b.verifyState} role="status">
        {b.verified ? `✔ verified (${b.checks.length} files, sha256 and contract)` : `✖ unverified: ${b.problems.length} integrity problem(s)`}
      </p>
      <dl>
        <dt>bundle_id</dt><dd><code data-testid="bundle-id">{m.bundleId}</code></dd>
        <dt>TFOpt</dt><dd>{m.tfoptVersion}</dd>
        <dt>commit</dt><dd>{#if m.gitCommit}<code title={m.gitCommit}>{m.gitCommit.slice(0, 10)}</code>{m.gitBranch ? ` (${m.gitBranch})` : ''}{m.gitDirty ? ' dirty' : ''}{:else}not recorded{/if}</dd>
        <dt>model</dt><dd>{m.modelId}{m.modelVariant ? ` / transform ${m.modelVariant}` : ''}</dd>
        <dt>config</dt><dd><code title={m.configSha256}>{m.configSha256.slice(0, 12)}</code></dd>
        <dt>schema</dt><dd>{m.schemaVersion} via contract {b.contract}{b.provisional ? ' (provisional)' : ''}</dd>
      </dl>
      {#if bad.length || b.problems.length}
        <div class="mismatch" data-testid="problem-list">
          <p>Integrity problems:</p>
          <ul>{#each b.problems as p}<li>{p.message}</li>{/each}</ul>
        </div>
      {/if}
    </section>
    {#if m.warnings.length || b.notices.length || b.warnings.length}
      <section>
        <h2>Warnings and notices</h2>
        {#each m.warnings as w}<p class="warn">{w.code ? `[${w.code}] ` : ''}{w.message}</p>{/each}
        {#each b.warnings as w}<p class="warn" data-testid="bundle-warning">{w}</p>{/each}
        {#each b.notices as n}<p class="dim">{n}</p>{/each}
      </section>
    {/if}
    {#if panel}
      <section aria-live="polite">
        <h2>Panel: {panel.title}</h2>
        <p>{panel.description}</p>
        <dl>
          <dt>tables</dt><dd>{panel.requires.map((r) => r.table).join(', ') || '—'}{panel.arrays?.length ? `; arrays ${panel.arrays.join(', ')}` : ''}</dd>
          <dt>TFOpt</dt><dd>{#if panel.source.fn}<code>{panel.source.fn}</code>{:else}—{/if}</dd>
          <dt>audit</dt><dd>{panel.source.audit.join(', ') || '—'}</dd>
        </dl>
      </section>
    {/if}
  {:else}
    <p class="dim">Open a bundle to see its provenance.</p>
  {/if}
</aside>

<style>
  .insp { grid-area: insp; background: var(--tov-surface); border-left: 1px solid var(--tov-border); padding: var(--tov-space-3) var(--tov-space-4); overflow-y: auto; width: 300px; font-size: var(--tov-text-sm); }
  .insp.closed { display: none; }
  h2 { font-size: var(--tov-text-sm); font-weight: 650; color: var(--tov-ink); margin: var(--tov-space-4) 0 6px; }
  section:first-child h2 { margin-top: 0; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 10px; margin: 0; }
  dt { color: var(--tov-ink-2); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; background: var(--tov-surface-2); font-weight: 600; margin: 0 0 8px; }
  .ok { background: var(--tov-ok-bg); color: var(--tov-ok-ink); } .bad { background: var(--tov-bad-bg); color: var(--tov-bad-ink); }
  .warn { background: var(--tov-warn-bg); color: var(--tov-warn-ink); padding: 4px 8px; border-radius: 4px; }
  .mismatch { background: var(--tov-bad-bg); color: var(--tov-bad-ink); padding: 4px 8px; border-radius: 4px; margin-top: 8px; }
  .mismatch ul { margin: 0; padding-left: 16px; }
  .mismatch p { margin: 0; font-weight: 600; }
  .dim { color: var(--tov-ink-2); }
</style>
