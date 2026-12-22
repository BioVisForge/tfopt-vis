/**
 * Gene symbols for display. From schema 1.1 the tables hold canonical ids (UniProt accessions) in `mrna` and `tf`, with
 * the symbols in separate columns. Joins, selection and URLs use the ids; an id becomes a symbol only where text is drawn.
 */
import type { LoadedBundle } from './bundle'
import { str } from '../transforms/table'

/** An id is a whole word: the site id "P12345-S-10-phospho" does not contain the id "P12345". */
const WORD = /[A-Za-z0-9_-]+/g

export class Names {
  private readonly labels = new Map<string, string>()

  /** `genes`: id → symbol (null: none). `withIds`: always show the id beside the symbol. */
  constructor(private readonly genes: ReadonlyMap<string, string | null>, withIds = false) {
    const count = new Map<string, number>()
    for (const [id, g] of genes) count.set(g ?? id, (count.get(g ?? id) ?? 0) + 1)
    for (const [id, g] of genes) this.labels.set(id, g === null || g === id ? id : withIds || count.get(g)! > 1 ? `${g} (${id})` : g)
  }

  /** No symbols known (schema 1.0): every method returns its input. */
  get empty(): boolean {
    return this.genes.size === 0
  }

  gene(id: string): string | null {
    return this.genes.get(id) ?? null
  }

  /** The symbol; the id when there is none; "symbol (id)" when several ids share the symbol. */
  label(id: string): string {
    return this.labels.get(id) ?? id
  }

  /** "symbol (id)", for lists that are searched by either. */
  full(id: string): string {
    const g = this.gene(id)
    return g === null || g === id ? id : `${g} (${id})`
  }

  /** Text with every id in it replaced by its label, in one pass (a label is never replaced again). */
  text(s: string): string {
    if (this.empty) return s
    return this.labels.get(s) ?? s.replace(WORD, (w) => this.labels.get(w) ?? w)
  }

  /** Rows with a `<column>_gene` column beside every column that holds ids only. */
  rows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
    if (this.empty || !rows.length) return rows
    const cols = Object.keys(rows[0])
    const ids = new Set(
      cols.filter((c) => {
        if (`${c}_gene` in rows[0]) return false
        let any = false
        for (const r of rows) {
          const v = r[c]
          if (v === null || v === undefined || v === '') continue
          if (typeof v !== 'string' || !this.genes.has(v)) return false
          any = true
        }
        return any
      }),
    )
    if (!ids.size) return rows
    return rows.map((r) => Object.fromEntries(cols.flatMap((c) => (ids.has(c) ? [[c, r[c]], [`${c}_gene`, typeof r[c] === 'string' ? this.gene(r[c] as string) : null]] : [[c, r[c]]]))))
  }

  /** Labels for text about two runs. When only one has symbols, ids are shown too: "G1" and "G1 (P12345)" differ. */
  static merge(a: Names, b: Names): Names {
    if (a.empty && b.empty) return a
    const genes = new Map(b.genes)
    for (const [id, g] of a.genes) genes.set(id, g ?? genes.get(id) ?? null)
    return new Names(genes, a.empty || b.empty)
  }
}

export const NO_NAMES = new Names(new Map())

const SOURCES: [table: string, id: string, gene: string][] = [
  ['edge_weights', 'mrna', 'target_gene'],
  ['edge_weights', 'tf', 'tf_gene'],
  ['regulator_weights', 'tf', 'tf_gene'],
]

export async function buildNames(b: LoadedBundle): Promise<Names> {
  const genes = new Map<string, string | null>()
  const add = (ids: (string | null)[], symbols: (string | null)[], keep: (i: number) => boolean = () => true) =>
    ids.forEach((id, i) => {
      if (id && keep(i) && !genes.get(id)) genes.set(id, symbols[i] || null)
    })
  for (const [table, id, gene] of SOURCES) {
    if (!b.hasTable(table, [id, gene])) continue
    const t = await b.table(table)
    add(str(t, id), str(t, gene))
  }
  if (b.hasTable('entities', ['input', 'id', 'gene'])) {
    // proteins only: a site row ("P12345 S_10") has its own id and the gene of its protein
    const t = await b.table('entities')
    const input = str(t, 'input')
    add(str(t, 'id'), str(t, 'gene'), (i) => !/\s/.test((input[i] ?? '').trim()))
  }
  return new Names(genes)
}
