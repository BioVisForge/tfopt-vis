<script lang="ts">
  /** What schema 1.1 adds to a run's provenance: study, units, network. Nothing is drawn for a 1.0 bundle. */
  import type { LoadedBundle } from '../model/bundle'
  import { restrictions } from '../derive/provenance'

  let { bundle }: { bundle: LoadedBundle } = $props()
  const m = $derived(bundle.meta)
  const net = $derived(m.network)
  const limits = $derived(restrictions(m))
  const kind = (v: { type: string; baseline: number | null }) => `${v.type}${v.baseline !== null ? `, baseline ${v.baseline}` : ''}`
  /** Per file, or per sheet for a study (its protein and phospho sheets both become input1). */
  const units = $derived.by(() => {
    if (m.study) return Object.entries(m.study.layers).map(([name, x]) => {
      const l = x as Record<string, any>
      return { name: `${name} (sheet ${l.sheet})`, unit: String(l.time_unit), kind: kind({ type: String(l.value_type), baseline: typeof l.baseline === 'number' ? l.baseline : null }) }
    })
    if (!m.time || !m.values) return []
    return (['input1', 'input3'] as const).map((k) => ({ name: k, unit: m.time![k].unit, kind: kind(m.values![k]) }))
  })
  /** Rows without a reference value to divide by; identifiers.unresolved does not list them. */
  const noReference = $derived(m.values ? (['input1', 'input3'] as const).map((name) => ({ name, ids: m.values![name].noReference })).filter((x) => x.ids.length) : [])
</script>

{#if m.study}
  <h2>Study</h2>
  <p data-testid="ov-study"><b>{m.study.name}</b>, condition fitted: <b>{m.study.condition}</b>{m.study.conditions.length > 1 ? ` (of ${m.study.conditions.join(', ')})` : ''}</p>
{/if}
{#if units.length}
  <h2>Units of the inputs</h2>
  <table class="tbl" data-testid="ov-units"><thead><tr><th scope="col">input</th><th scope="col">time unit</th><th scope="col">values</th></tr></thead>
    <tbody>{#each units as u}<tr><th scope="row">{u.name}</th><td>{u.unit}</td><td>{u.kind}</td></tr>{/each}</tbody>
  </table>
  {#each noReference as x}<p class="s" data-testid="no-reference">Left out of {x.name} because the reference value is missing or not usable ({x.ids.length}): {bundle.names.text(x.ids.join(', '))}</p>{/each}
  <p class="s">As declared by the user. TFOpt fits and this viewer shows minutes and {m.values?.fittedScale === 'linear_fc' ? 'linear fold changes' : (m.values?.fittedScale ?? 'the fitted scale')}.</p>
{/if}
{#if net}
  <h2>Network</h2>
  <div data-testid="ov-network">
    {#if limits.length}<p>{#each limits as l}<span class="limit" data-testid="network-limit">{l}</span> {/each}<span class="s">Repeated in every figure, CSV and report export.</span></p>{/if}
    <table class="tbl"><thead><tr><th scope="col">source</th><th scope="col">licence</th><th scope="col">score</th><th scope="col">edges used</th><th scope="col">left out</th></tr></thead>
      <tbody>{#each net.sources as x}<tr><th scope="row">{x.name}</th><td>{x.licence ?? '—'}</td><td>{x.scoreKind ?? '—'}</td><td>{x.edgesUsed ?? '—'}</td><td>{x.edgesLeftOut ?? '—'}</td></tr>{/each}</tbody>
    </table>
    <p class="s">Scores are not used as weights: α and β come from the fit.{net.signConflicts ? ` ${net.signConflicts} edge(s) have conflicting signs in the sources.` : ''}</p>
    <p class="s">Edges sha256 (the network’s identity) <code title={net.edgesSha256}>{net.edgesSha256.slice(0, 16)}…</code> · entity list sha256 <code title={net.inputSha256}>{net.inputSha256.slice(0, 16)}…</code> · {net.format}, {net.builder ?? 'builder not recorded'}</p>
    <p class="s" data-testid="network-storage">{net.byReference ? 'Stored by reference: the network’s files and input4 are named by sha256 only. They are not in this bundle on purpose; ask the author of the run or build the network again.' : net.notCopied ? 'The network’s files are not in this bundle: they were missing or had changed when the bundle was written, so they are named by sha256 only.' : 'The network’s files are in the bundle (provenance/network/).'}</p>
  </div>
{/if}

<style>
  h2 { font-size: var(--tov-text-md); margin: var(--tov-space-4) 0 var(--tov-space-2); }
  .s { font-size: var(--tov-text-xs); color: var(--tov-ink-2); margin: 4px 0; }
  .tbl { border-collapse: collapse; background: var(--tov-surface); border: 1px solid var(--tov-border); font-size: var(--tov-text-sm); margin: 6px 0; }
  .tbl th, .tbl td { padding: 4px 12px; text-align: left; border-bottom: 1px solid var(--tov-border); vertical-align: top; }
  .limit { display: inline-block; margin-right: 6px; background: var(--tov-warn-bg); color: var(--tov-warn-ink); border: 1px solid var(--tov-warn-border); border-radius: 999px; padding: 1px 10px; font-size: var(--tov-text-sm); }
  p { font-size: var(--tov-text-sm); }
</style>
