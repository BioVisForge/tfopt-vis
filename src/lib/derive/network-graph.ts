/**
 * Deterministic layout and sizes of the TF → mRNA network (net-graph; no graph library): a two-column bipartite layout
 * ordered by barycentres, TFOpt's edge widths and node sizes (tfopt/fitanalysis/networks.py). Same input → same
 * positions (unit-tested). Layout adapted from kinopt-vis src/lib/derive/graph.ts (see NOTICE).
 */

export interface Placed {
  id: string
  x: number
  y: number
}

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Mean position of the neighbours; nodes without neighbours keep their rank. */
function barycentre(ids: string[], nbrs: Map<string, string[]>, pos: Map<string, number>): string[] {
  const score = (id: string, i: number) => {
    const n = (nbrs.get(id) ?? []).filter((x) => pos.has(x))
    return n.length ? n.reduce((s, x) => s + pos.get(x)!, 0) / n.length : i
  }
  return ids.map((id, i) => ({ id, s: score(id, i) })).sort((a, b) => a.s - b.s || byName(a.id, b.id)).map((x) => x.id)
}

/** Left column: the `from` end of each edge (TFs); right column: the `to` end (targets). y in [0, 1]. */
export function bipartite(edges: { from: string; to: string }[]): { left: Placed[]; right: Placed[] } {
  const nb = new Map<string, string[]>()
  for (const e of edges) {
    ;(nb.get(e.from) ?? nb.set(e.from, []).get(e.from)!).push(e.to)
    ;(nb.get(e.to) ?? nb.set(e.to, []).get(e.to)!).push(e.from)
  }
  let left = [...new Set(edges.map((e) => e.from))].sort((a, b) => nb.get(b)!.length - nb.get(a)!.length || byName(a, b))
  let right = [...new Set(edges.map((e) => e.to))].sort(byName)
  const ix = (ids: string[]) => new Map(ids.map((id, i) => [id, ids.length > 1 ? i / (ids.length - 1) : 0.5]))
  for (let pass = 0; pass < 4; pass++) {
    right = barycentre(right, nb, ix(left))
    left = barycentre(left, nb, ix(right))
  }
  const L = ix(left), R = ix(right)
  return { left: left.map((id) => ({ id, x: 0, y: L.get(id)! })), right: right.map((id) => ({ id, x: 1, y: R.get(id)! })) }
}

/** TFOpt's edge width 1 + 5·w/max(w) (px). */
export function edgeWidth(w: number, max: number): number {
  return 1 + (5 * (Number.isFinite(w) ? Math.abs(w) : 0)) / (max > 0 ? max : 1)
}

/** Width classes (px) the edges are drawn in, so that exports stay one path per class. */
export const WIDTH_CLASSES = [1, 2.25, 3.5, 4.75, 6]

/** The width class nearest to TFOpt's width. */
export function widthClass(w: number, max: number): number {
  const px = edgeWidth(w, max)
  return WIDTH_CLASSES.reduce((best, c) => (Math.abs(c - px) < Math.abs(best - px) ? c : best), WIDTH_CLASSES[0])
}

/** TFOpt's node size 12 + 2·log1p(degree) (a diameter in px); the dot radius is half of it. */
export function nodeSize(degree: number): number {
  return 12 + 2 * Math.log1p(Math.max(0, Number.isFinite(degree) ? degree : 0))
}
