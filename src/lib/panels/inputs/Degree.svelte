<script lang="ts">
  /**
   * TFs per target and targets per TF (edge_weights), and the input4 edges TFOpt excluded because the TF has no
   * input1 / input3 series (audit B20). Adapted from kinopt-vis panels/inputs/Degree.svelte (see NOTICE).
   */
  import { Plot, RectY, BarX } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { degrees, excludedEdges, provenanceInputs, type Edge } from '../../derive/inputs-coverage'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let ew = $state.raw<Table | null>(null)
  let in4 = $state.raw<{ edges: Edge[] | null; byReference: boolean; notes: string[] }>({ edges: null, byReference: false, notes: [] })
  // both in one update: the histograms and the excluded edges change together
  $effect(() => {
    Promise.all([bundle.table('edge_weights'), provenanceInputs(bundle)]).then(([e, p]) => {
      in4 = { edges: p.input4, byReference: p.byReference, notes: p.notes.filter((n) => n.includes('input4')) }
      ew = e
    })
  })
  const deg = $derived(ew ? degrees(ew) : { perTarget: [], perTf: [] })
  const excluded = $derived(ew && in4.edges ? excludedEdges(in4.edges, ew) : [])
  const lost = $derived(new Set(excluded.map((e) => e.mrna)))
  const hist = $derived.by(() => {
    const max = Math.max(1, ...deg.perTarget.map((r) => r.tfs))
    return Array.from({ length: max }, (_, i) => ({
      n: i + 1, x1: i + 0.6, x2: i + 1.4,
      targets: deg.perTarget.filter((r) => r.tfs === i + 1).length,
      lacking: deg.perTarget.filter((r) => r.tfs === i + 1 && lost.has(r.mrna)).length,
    }))
  })
  const shownTfs = $derived(deg.perTf.slice(0, 40))
  $effect(() => {
    report.rows = [
      ...deg.perTarget.map((r) => ({ kind: 'target', name: r.mrna, tfs: r.tfs, excluded_input4_tfs: in4.edges ? excluded.filter((e) => e.mrna === r.mrna).map((e) => e.tf).join(' ') : null, targets: null })),
      ...deg.perTf.map((r) => ({ kind: 'TF', name: r.tf, tfs: null, excluded_input4_tfs: null, targets: r.targets })),
      ...excluded.map((e) => ({ kind: 'excluded input4 edge', name: `${e.tf} → ${e.mrna}`, tfs: null, excluded_input4_tfs: e.tf, targets: null })),
    ]
    report.notes = [
      `${deg.perTarget.length} targets, ${deg.perTf.length} TFs, ${ew?.rows ?? 0} edges (edge_weights).`,
      in4.edges
        ? excluded.length
          ? `${excluded.length} of ${in4.edges.length} input4 edge(s) are not in the model (the TF has no input1 row and no input3 mRNA): ${excluded.map((e) => `${e.tf} → ${e.mrna}`).join(', ')}.`
          : `Every one of the ${in4.edges.length} input4 edges is in the model.`
        : `Excluded input4 edges cannot be listed: ${in4.notes.join(' ') || 'provenance/inputs/input4.csv is not available.'}`,
    ]
  })
</script>

{#if !ew}<Loading />{:else}
  <div class="two">
    <Plot height={220} grid x={{ label: 'TFs per target', ticks: hist.map((h) => h.n) }} y={{ label: 'Targets' }} color={{ scheme: { 'all targets': '#9ecae1', 'targets with an excluded input4 TF': '#D55E00' }, legend: true }}>
      <RectY data={hist} x1="x1" x2="x2" y1={0} y2="targets" fill="all targets" />
      <RectY data={hist} x1="x1" x2="x2" y1={0} y2="lacking" fill="targets with an excluded input4 TF" />
    </Plot>
    <Plot height={Math.max(160, 16 * shownTfs.length + 50)} grid x={{ label: 'Targets per TF' }} y={{ type: 'band', label: '', domain: shownTfs.map((r) => r.tf) }}>
      <BarX data={shownTfs} x="targets" y="tf" fill="#0072B2" />
    </Plot>
  </div>
  {#if in4.edges}
    <p class="excl" data-testid="excluded-edges">
      Excluded input4 edges: {excluded.length ? bundle.names.text(excluded.map((e) => `${e.tf} → ${e.mrna}`).join(', ')) : 'none'}
    </p>
  {:else if in4.byReference}
    <p class="excl" data-testid="excluded-edges">The network is stored by reference, so input4.csv is not in this bundle: excluded edges are not known.</p>
  {:else}
    <p class="excl" data-testid="excluded-edges">provenance/inputs/input4.csv is absent: excluded edges are not known.</p>
  {/if}
{/if}
<style>
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .excl { font-size: var(--tov-text-sm); color: var(--tov-ink-2); margin: 4px 0 0; }
</style>
