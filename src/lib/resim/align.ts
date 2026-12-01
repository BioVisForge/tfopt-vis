/**
 * TFOpt's time alignment of input1 (MS grid) to the RNA times (tfopt/processing/tfseries.py `align_to_rna`, used by
 * tfopt/fitanalysis/workbook.py `workbook_signals`): `by_time` copies the value where the MS grid has the RNA time and
 * otherwise evaluates a PCHIP interpolant over the whole MS grid (scipy.interpolate.PchipInterpolator, ported below
 * with scipy's formulas and evaluation order); `legacy_position` takes the last len(RNA) columns. A series with any
 * missing MS value is missing at every RNA time (workbook_signals sets the whole aligned row to NaN).
 */

/** RFC-4180-ish CSV (pandas `to_csv`): commas, double-quoted fields, "" escapes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''))
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0)

/** scipy PchipInterpolator._edge_case. */
function edgeCase(h0: number, h1: number, m0: number, m1: number): number {
  let d = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1)
  const mask = sign(d) !== sign(m0)
  const mask2 = sign(m0) !== sign(m1) && Math.abs(d) > 3 * Math.abs(m0)
  if (mask) d = 0
  else if (mask2) d = 3 * m0
  return d
}

/** scipy PchipInterpolator._find_derivatives. */
export function pchipDerivatives(x: ArrayLike<number>, y: ArrayLike<number>): Float64Array {
  const n = y.length
  const hk = Float64Array.from({ length: n - 1 }, (_, i) => x[i + 1] - x[i])
  const mk = Float64Array.from({ length: n - 1 }, (_, i) => (y[i + 1] - y[i]) / hk[i])
  const dk = new Float64Array(n)
  if (n === 2) {
    dk[0] = dk[1] = mk[0]
    return dk
  }
  for (let i = 0; i < n - 2; i++) {
    const condition = sign(mk[i + 1]) !== sign(mk[i]) || mk[i + 1] === 0 || mk[i] === 0
    if (condition) dk[i + 1] = 0
    else {
      const w1 = 2 * hk[i + 1] + hk[i]
      const w2 = hk[i + 1] + 2 * hk[i]
      const whmean = (w1 / mk[i] + w2 / mk[i + 1]) / (w1 + w2)
      dk[i + 1] = 1.0 / whmean
    }
  }
  dk[0] = edgeCase(hk[0], hk[1], mk[0], mk[1])
  dk[n - 1] = edgeCase(hk[n - 2], hk[n - 3], mk[n - 2], mk[n - 3])
  return dk
}

/** PCHIP value at xp (scipy: CubicHermiteSpline coefficients, PPoly interval search and power-form evaluation). */
export function pchip(x: ArrayLike<number>, y: ArrayLike<number>, xp: number): number {
  const n = x.length
  const d = pchipDerivatives(x, y)
  // PPoly: interval i with x[i] <= xp < x[i+1], the last interval closed
  let i = 0
  while (i < n - 2 && xp >= x[i + 1]) i++
  const dx = x[i + 1] - x[i]
  const slope = (y[i + 1] - y[i]) / dx
  const t = (d[i] + d[i + 1] - 2 * slope) / dx
  const c = [t / dx, (slope - d[i]) / dx - t, d[i], y[i]]
  const s = xp - x[i]
  let res = 0
  let z = 1
  for (let k = c.length - 1; k >= 0; k--) {
    res = res + c[k] * z
    z *= s
  }
  return res
}

export type Alignment = 'by_time' | 'legacy_position'

/** One input1 series on the MS grid → values at the RNA times; `interpolated[k]` marks PCHIP values. */
export function alignToRna(values: ArrayLike<number>, ms: number[], rna: number[], alignment: Alignment = 'by_time') {
  const out = new Float64Array(rna.length)
  const interpolated = new Array<boolean>(rna.length).fill(false)
  const msIndex = new Array<number>(rna.length).fill(-1)
  const missing = Array.from(values).some((v) => !Number.isFinite(v))
  if (alignment === 'legacy_position') {
    const off = ms.length - rna.length
    rna.forEach((_, k) => {
      out[k] = values[off + k]
      msIndex[k] = off + k
    })
  } else {
    const pos = new Map(ms.map((t, k) => [t, k]))
    // workbook_signals aligns np.nan_to_num(values) and then blanks rows with a missing value
    const v = Float64Array.from(values, (x) => (Number.isFinite(x) ? x : 0))
    rna.forEach((t, k) => {
      const j = pos.get(t)
      if (j !== undefined) {
        out[k] = v[j]
        msIndex[k] = j
      } else {
        if (t < ms[0] || t > ms[ms.length - 1]) throw new Error(`RNA time ${t} lies outside the MS grid`)
        out[k] = pchip(ms, v, t)
        interpolated[k] = true
      }
    })
  }
  if (missing) out.fill(NaN)
  return { values: out, interpolated, msIndex, missing }
}

export interface Input1Row {
  gene: string
  /** '' for a protein row. */
  psite: string
  /** Values on the MS grid (NaN = missing). */
  ms: Float64Array
}

/** input1.csv (GeneID, Psite, one column per MS time point). */
export function readInput1(text: string): Input1Row[] {
  const [head, ...rows] = parseCsv(text)
  const gi = head.indexOf('GeneID'), pi = head.indexOf('Psite')
  if (gi < 0 || pi < 0) throw new Error('input1.csv has no GeneID / Psite columns')
  const cols = head.map((_, k) => k).filter((k) => k !== gi && k !== pi)
  return rows.map((r) => ({
    gene: (r[gi] ?? '').trim(),
    psite: (r[pi] ?? '').trim(),
    ms: Float64Array.from(cols, (k) => (r[k] === undefined || r[k].trim() === '' ? NaN : Number(r[k]))),
  }))
}

/** input3.csv (GeneID, one column per RNA time point). */
export function readInput3(text: string): Map<string, Float64Array> {
  const [head, ...rows] = parseCsv(text)
  const gi = head.indexOf('GeneID')
  const cols = head.map((_, k) => k).filter((k) => k !== gi)
  const out = new Map<string, Float64Array>()
  for (const r of rows) {
    const g = (r[gi] ?? '').trim()
    if (!out.has(g)) out.set(g, Float64Array.from(cols, (k) => (r[k] === undefined || r[k].trim() === '' ? NaN : Number(r[k]))))
  }
  return out
}
