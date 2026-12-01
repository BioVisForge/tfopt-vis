<script lang="ts">
  /** Tables of a newer 1.x bundle that this viewer's contract does not know: shown as data, never dropped. */
  import type { PanelProps } from '../types'
  import { rows as tableRows } from '../../transforms/table'
  import RawRows from '../../ui/RawRows.svelte'

  let { bundle, report }: PanelProps = $props()
  const unknown = $derived(bundle.unknownTables())
  let data = $state.raw<Record<string, Record<string, unknown>[]>>({})
  $effect(() => {
    for (const f of unknown) bundle.table(f.table!).then((t) => (data = { ...data, [f.table!]: tableRows(t) }))
  })
  $effect(() => {
    report.rows = unknown.map((f) => ({ table: f.table, path: f.path, rows: f.rows ?? null, columns: (f.columns ?? []).map((c) => `${c.name}:${c.dtype}`).join(' ') }))
    report.notes = [unknown.length ? `${unknown.length} table(s) that the vendored contract ${bundle.contract} does not know; shown as raw data.` : 'Every table of this bundle is known to the vendored contract.']
  })
</script>

{#if !unknown.length}<p class="none" data-testid="no-other-tables">None: every table of this bundle has a panel.</p>{/if}
{#each unknown as f (f.path)}
  <h4>{f.table} <span class="dim">({f.rows ?? '?'} rows)</span></h4>
  <RawRows rows={data[f.table!] ?? []} caption={`Table ${f.table}`} />
{/each}
<style>.none, .dim { color: var(--tov-ink-2); font-size: var(--tov-text-sm); } h4 { margin: 6px 0 2px; font-size: var(--tov-text-sm); }</style>
