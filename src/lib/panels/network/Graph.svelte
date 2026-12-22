<script lang="ts">
  /**
   * TF → target mRNA network (network_edges, network_nodes, knockout_effects; audit F20–F22): modes contribution /
   * knockout / α as tfopt.fitanalysis.networks.build_network, TFOpt's widths and node sizes, filters, a deterministic
   * bipartite layout. Adapted from kinopt-vis net-alpha (see NOTICE).
   */
  import { untrack } from 'svelte'
  import { Plot, Line, Dot, Text } from '../../plot'
  import type { PanelProps } from '../types'
  import type { Table } from '../../model/types'
  import { num, str } from '../../transforms/table'
  import { bipartite, nodeSize, widthClass, WIDTH_CLASSES } from '../../derive/network-graph'
  import { current } from '../common'
  import { app } from '../../ui/state.svelte'
  import { usePanelState } from '../../ui/panelState'
  import Loading from '../Loading.svelte'

  let { bundle, report }: PanelProps = $props()
  const ps = usePanelState(untrack(() => bundle))
  let tabs = $state.raw<{ e: Table; n: Table; ko: Table; ew: Table | null } | null>(null)
  type Mode = 'contribution' | 'knockout' | 'alpha'
  let mode = $state(ps.get<Mode>('mode', 'contribution'))
  let sign = $state(ps.get<'all' | 'positive' | 'negative'>('sign', 'all'))
  let minAlpha = $state(ps.get('minAlpha', 0))
  let tfFilter = $state(ps.get('tfFilter', ''))
  let targetFilter = $state(ps.get('targetFilter', ''))
  $effect(() => ps.set('mode', mode))
  $effect(() => ps.set('sign', sign))
  $effect(() => ps.set('minAlpha', minAlpha))
  $effect(() => ps.set('tfFilter', tfFilter))
  $effect(() => ps.set('targetFilter', targetFilter))
  $effect(() => {
    Promise.all([bundle.table('network_edges'), bundle.table('network_nodes'), bundle.table('knockout_effects'), bundle.hasTable('edge_weights', ['network_sign']) ? bundle.table('edge_weights') : null]).then(([e, n, ko, ew]) => (tabs = { e, n, ko, ew }))
  })
  const all = $derived.by(() => {
    if (!tabs) return []
    const { e, ko } = tabs
    const KM = str(ko, 'mrna'), KT = str(ko, 'tf'), KD = num(ko, 'delta_auc')
    const delta = new Map<string, number>()
    for (let i = 0; i < ko.rows; i++) delta.set(`${KM[i]}\u0000${KT[i]}`, KD[i])
    const T = str(e, 'tf'), M = str(e, 'mrna'), A = num(e, 'alpha'), SA = num(e, 'signed_auc'), D = num(e, 'delta_auc'), S = num(e, 'sign'), W = num(e, 'weight')
    const net = new Map<string, number | null>() // null: not known (TFOpt had no edge table)
    if (tabs.ew) {
      const EM = str(tabs.ew, 'mrna'), ET = str(tabs.ew, 'tf'), NS = num(tabs.ew, 'network_sign')
      EM.forEach((m, i) => net.set(`${m}\u0000${ET[i]}`, Number.isFinite(NS[i]) ? NS[i] : null))
    }
    return Array.from({ length: e.rows }, (_, i) => {
      const d = delta.get(`${M[i]}\u0000${T[i]}`) ?? D[i]
      return { tf: T[i]!, mrna: M[i]!, alpha: A[i], signed_auc: SA[i], delta_auc: d, contribSign: S[i], contribWeight: W[i], networkSign: net.get(`${M[i]}\u0000${T[i]}`) ?? null }
    })
  })
  const edges = $derived(
    all
      .map((x) => {
        // build_network: contribution → sign and |signed AUC| (else |α|); knockout → sign and |ΔAUC| (else |α|); α → |α|, sign of the contribution
        const s = mode === 'knockout' ? (Number.isFinite(x.delta_auc) ? Math.sign(x.delta_auc) : NaN) : x.contribSign
        const w = mode === 'contribution' ? x.contribWeight : mode === 'knockout' ? (Number.isFinite(x.delta_auc) ? Math.abs(x.delta_auc) : Math.abs(x.alpha)) : Math.abs(x.alpha)
        return { ...x, sign: s, weight: w }
      })
      .filter((x) => (sign === 'all' || (sign === 'positive' ? x.sign > 0 : x.sign < 0)) && !(Math.abs(x.alpha) < minAlpha) && (!tfFilter || x.tf === tfFilter) && (!targetFilter || x.mrna === targetFilter)),
  )
  const tfOptions = $derived([...new Set(all.map((x) => x.tf))].sort())
  const targetOptions = $derived([...new Set(all.map((x) => x.mrna))].sort())
  const degree = $derived.by(() => {
    const m = new Map<string, number>()
    if (!tabs) return m
    const N = str(tabs.n, 'node'), D = num(tabs.n, 'degree')
    for (let i = 0; i < tabs.n.rows; i++) m.set(N[i]!, D[i])
    return m
  })
  const tfId = (tf: string) => `tf::${tf}`
  const tgId = (m: string) => `target::${m}`
  const layout = $derived(bipartite(edges.map((x) => ({ from: tfId(x.tf), to: tgId(x.mrna) }))))
  const pos = $derived(new Map([...layout.left, ...layout.right].map((p) => [p.id, p])))
  const maxW = $derived(Math.max(0, ...edges.map((x) => (Number.isFinite(x.weight) ? x.weight : 0))))
  const segs = $derived(
    edges.flatMap((x, i) => {
      const a = pos.get(tfId(x.tf)), b = pos.get(tgId(x.mrna))
      if (!a || !b) return []
      const cls = x.sign > 0 ? 'positive' : x.sign < 0 ? 'negative' : 'no sign'
      const w = widthClass(x.weight, maxW)
      return [{ id: i, x: a.x, y: a.y, cls, w }, { id: i, x: b.x, y: b.y, cls, w }]
    }),
  )
  const selTf = $derived(current(tfOptions, app.ctx.tf))
  const selTarget = $derived(current(targetOptions, app.ctx.target))
  const nodes = $derived(
    [...layout.left, ...layout.right].map((p) => {
      const isTf = p.x === 0
      const name = p.id.replace(/^tf::|^target::/, '')
      return { ...p, name, kind: isTf ? 'TF' : 'mRNA', r: nodeSize(degree.get(p.id) ?? 0) / 2, sel: isTf ? name === selTf : name === selTarget }
    }),
  )
  const COL = { positive: '#249269', negative: '#c23c4b', 'no sign': '#999999', TF: '#56B4E9', mRNA: '#E69F00' }
  const pick = (_e: Event, d: any) => app.setCtx(d.kind === 'TF' ? 'tf' : 'target', d.name)
  $effect(() => {
    report.rows = edges.map((x) => ({ tf: x.tf, mrna: x.mrna, alpha: x.alpha, signed_auc: Number.isFinite(x.signed_auc) ? x.signed_auc : null, delta_auc: Number.isFinite(x.delta_auc) ? x.delta_auc : null, mode, sign: Number.isFinite(x.sign) ? x.sign : null, weight: Number.isFinite(x.weight) ? x.weight : null, ...(tabs?.ew ? { sign_in_network: x.networkSign } : {}) }))
    const how = mode === 'contribution' ? 'sign of the signed contribution AUC, weight |signed AUC| (|α| when null) — network_edges as TFOpt writes it' : mode === 'knockout' ? 'sign and weight |ΔAUC| of the knockout (knockout_effects; |α| when null)' : 'weight |α|, colour the sign of the contribution'
    const signed = all.filter((x) => x.networkSign)
    const known = all.filter((x) => x.networkSign !== null).length
    const differ = signed.filter((x) => Number.isFinite(x.contribSign) && x.contribSign !== 0 && Math.sign(x.contribSign) !== Math.sign(x.networkSign!)).length
    report.notes = [
      `TFs (left) → target mRNAs (right), ${edges.length} of ${all.length} edges after the filters. Mode ${mode}: ${how}. Width 1 + 5·w/max(w) (TFOpt), drawn in ${WIDTH_CLASSES.length} classes; green positive, red negative, grey no sign. Node size 12 + 2·log1p(degree) (network_nodes.degree, the whole network). Layout: two columns ordered by barycentres (deterministic). Selected TF and target ringed; click a node to select it.`,
      ...(tabs?.ew && !known ? ['Sign in network: not known, the network’s edge table was not available when the bundle was written (sign_in_network is empty in the data).'] : tabs?.ew ? [`Sign in network: the source network records a sign for ${signed.length} of ${all.length} edges (sign_in_network in the data; 0 = none recorded). The fit does not use it. The sign of the fitted contribution differs from the recorded one for ${differ} edge(s).`] : []),
    ]
  })
</script>

{#if !tabs}<Loading />{:else}
  <div class="controls">
    <label>Mode <select bind:value={mode}><option value="contribution">contribution</option><option value="knockout">knockout (ΔAUC)</option><option value="alpha">α</option></select></label>
    <label>Sign <select bind:value={sign}><option value="all">all</option><option value="positive">positive</option><option value="negative">negative</option></select></label>
    <label>Min α <input type="number" min="0" max="1" step="0.05" bind:value={minAlpha} style="width:5em" /></label>
    <label>TF <select bind:value={tfFilter}><option value="">all</option>{#each tfOptions as t (t)}<option value={t}>{bundle.names.full(t)}</option>{/each}</select></label>
    <label>Target <select bind:value={targetFilter}><option value="">all</option>{#each targetOptions as t (t)}<option value={t}>{bundle.names.full(t)}</option>{/each}</select></label>
  </div>
  {#if !edges.length}<p class="none">No edge passes the filters.</p>{/if}
  <Plot height={Math.max(260, 34 * Math.max(layout.left.length, layout.right.length, 1) + 60)} inset={30} marginLeft={70} marginRight={90} x={{ axis: false, domain: [0, 1] }} y={{ axis: false, domain: [1, 0] }} color={{ scheme: COL, legend: true }}>
    {#each WIDTH_CLASSES as w (w)}
      <Line data={segs.filter((s) => s.w === w)} x="x" y="y" z="id" stroke="cls" strokeWidth={w} opacity={0.8} />
    {/each}
    <Dot data={nodes} x="x" y="y" r={(d: any) => d.r} fill="kind" stroke="white" strokeWidth={1} onclick={pick} />
    <Dot data={nodes.filter((n) => n.sel)} x="x" y="y" r={(d: any) => d.r + 3} fill="transparent" stroke="#D55E00" strokeWidth={3} />
    <Text data={nodes.filter((n) => n.kind === 'TF')} x="x" y="y" text="name" dx={-14} textAnchor="end" fontSize={11} />
    <Text data={nodes.filter((n) => n.kind === 'mRNA')} x="x" y="y" text="name" dx={14} textAnchor="start" fontSize={11} />
  </Plot>
{/if}
<style>
  .controls { display: flex; flex-wrap: wrap; gap: 4px 12px; }
  .none { color: var(--tov-ink-2); font-size: var(--tov-text-sm); margin: 0; }
</style>
