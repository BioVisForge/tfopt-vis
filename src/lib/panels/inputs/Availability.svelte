<script lang="ts">
  /**
   * Which data exist per TF (input1 protein row, input1 sites, input3 mRNA) and which the model used
   * (regulator_weights.source, resim/tf_series.source), and which observed values are missing per target and time
   * (audit B21). Adapted from kinopt-vis panels/inputs/Availability.svelte (see NOTICE).
   */
  import { Plot, Cell, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import { provenanceInputs, tfAvailability, type TfAvailability } from '../../derive/inputs-coverage'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  let obs = $state.raw<Table | null>(null)
  let tfs = $state.raw<TfAvailability[]>([])
  let provNotes = $state.raw<string[]>([])
  // everything in one update: the grids' domains and their cells must change together
  $effect(() => {
    Promise.all([
      bundle.table('observed'), bundle.table('regulator_weights'), bundle.table('edge_weights'),
      bundle.hasTable('tf_series') ? bundle.table('tf_series') : null, provenanceInputs(bundle),
    ]).then(([o, rw, ew, ts, p]) => {
      tfs = tfAvailability(rw, ew, ts, p.input1, p.input3, p.input4)
      provNotes = p.notes
      obs = o
    })
  })
  const unresolved = $derived(bundle.meta.unresolved)
  const KINDS = ['input1 protein', 'input1 sites', 'input3 mRNA', 'TF-level series used'] as const
  const STATUS = { 'used by the model': '#009E73', 'present, not used': '#56B4E9', 'absent': '#bbbbbb', 'not known (input file absent)': '#E69F00' } as const
  type Status = keyof typeof STATUS
  const status = (present: boolean | null, used: boolean): Status => (used ? 'used by the model' : present === null ? 'not known (input file absent)' : present ? 'present, not used' : 'absent')
  const tfCells = $derived(
    tfs.flatMap((a) => {
      const siteUsed = a.sitesUsed > 0 || a.tfLevelSource === 'first_site'
      return [
        { tf: a.tf, kind: KINDS[0], status: status(a.protein, a.tfLevelSource === 'protein'), text: a.protein === null ? '?' : a.protein ? 'yes' : 'no' },
        { tf: a.tf, kind: KINDS[1], status: status(a.sites === null ? null : a.sites > 0, siteUsed), text: a.sites === null ? `${a.sitesUsed} used` : `${a.sitesUsed} / ${a.sites}` },
        { tf: a.tf, kind: KINDS[2], status: status(a.mrna, a.tfLevelSource === 'mrna'), text: a.mrna === null ? '?' : a.mrna ? 'yes' : 'no' },
        { tf: a.tf, kind: KINDS[3], status: (a.tfLevelSource ? 'used by the model' : 'absent') as Status, text: a.tfLevelSource ?? (a.inModel ? 'none' : 'not in model') },
      ]
    }),
  )
  const obsCells = $derived.by(() => {
    if (!obs) return []
    const M = str(obs, 'mrna'), T = num(obs, 'time'), V = obs.columns.value.valid
    return Array.from({ length: obs.rows }, (_, i) => ({ target: M[i]!, t: String(T[i]), time: T[i], status: !V || V[i] ? 'present' : 'missing' }))
  })
  const targets = $derived([...new Set(obsCells.map((c) => c.target))])
  const times = $derived([...new Set(obsCells.map((c) => c.time))].sort((a, b) => a - b).map(String))
  $effect(() => {
    report.rows = [
      ...tfs.map((a) => ({ kind: 'TF', name: a.tf, time: null, input1_protein: a.protein, input1_sites: a.sites, input3_mrna: a.mrna, in_model: a.inModel, tf_level_source: a.tfLevelSource, tf_series_source: a.seriesSource, sites_used: a.sitesUsed, status: null })),
      ...obsCells.map((c) => ({ kind: 'observed', name: c.target, time: c.time, input1_protein: null, input1_sites: null, input3_mrna: null, in_model: null, tf_level_source: null, tf_series_source: null, sites_used: null, status: c.status })),
      ...unresolved.map((u) => ({ kind: `not mapped (${u.table})`, name: u.input, time: null, input1_protein: null, input1_sites: null, input3_mrna: null, in_model: false, tf_level_source: null, tf_series_source: null, sites_used: null, status: `${u.status}: ${u.reason}` })),
    ]
    const miss = obsCells.filter((c) => c.status === 'missing').length
    const out = tfs.filter((a) => !a.inModel).map((a) => a.tf)
    report.notes = [
      `Per TF: the input1 protein row, the number of input1 sites (used / present), the input3 mRNA, and the TF-level series the model used (regulator_weights.source: protein, mrna, first_site; ${tfs.some((a) => a.seriesSource) ? 'resim/tf_series names it in the data view' : 'resim/tf_series absent'}). With tf_protein_source = protein_then_mrna the mRNA is used only when input1 has no protein row.`,
      ...(out.length ? [`Not in the model (no input1 row, no input3 mRNA): ${out.join(', ')}.`] : []),
      ...(provNotes.length ? [`${provNotes.join(' ')} Only what the tables say is shown for those inputs (“?”).`] : []),
      `Observed: ${targets.length} targets × ${times.length} time points, ${miss} missing value(s). A missing value is a gap, never 0.`,
    ]
  })
</script>

{#if !obs}<Loading />{:else}
  <Plot height={Math.max(130, 26 * tfs.length + 90)} x={{ type: 'band', label: '', domain: [...KINDS] }} y={{ type: 'band', label: 'TF', domain: tfs.map((a) => a.tf) }} color={{ scheme: STATUS, legend: true }}>
    <Cell data={tfCells} x="kind" y="tf" fill="status" inset={1} />
    <Text data={tfCells} x="kind" y="tf" text="text" fontSize={10} fill="#111" />
  </Plot>
  <Plot height={Math.min(900, 16 * targets.length + 90)} x={{ type: 'band', label: 'Time (min)', domain: times }} y={{ type: 'band', label: 'Target', domain: targets }} color={{ scheme: { 'present': '#56B4E9', 'missing': '#D55E00' }, legend: true }}>
    <Cell data={obsCells} x="t" y="target" fill="status" inset={0.5} />
  </Plot>
  {#if unresolved.length}
    <div data-export-skip data-testid="not-mapped">
      <h2>Not mapped: {unresolved.length} input row(s) without a canonical id, left out by TFOpt</h2>
      <table><thead><tr><th scope="col">input</th><th scope="col">row</th><th scope="col">status</th><th scope="col">reason</th></tr></thead>
        <tbody>{#each unresolved.slice(0, 100) as u}<tr><td>{u.table}</td><td>{u.input}</td><td>{u.status}</td><td>{u.reason}</td></tr>{/each}</tbody></table>
      {#if unresolved.length > 100}<p>First 100 shown; the panel’s data has all.</p>{/if}
    </div>
  {/if}
{/if}
<style>
  table { border-collapse: collapse; font-size: var(--tov-text-sm); }
  th, td { text-align: left; padding: 2px 10px 2px 0; border-bottom: 1px solid var(--tov-border); }
</style>
