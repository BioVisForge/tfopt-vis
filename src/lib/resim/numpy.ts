/**
 * The few NumPy reductions TFOpt's analysis uses, with NumPy's own summation order, so that recomputed values agree
 * with TFOpt's to the last bits instead of to ~1e-16 relative: `np.sum` / `np.add.reduce` over a contiguous float64
 * array is a pairwise sum (numpy/_core/src/umath/loops_utils.h.src, `pairwise_sum`: blocks of 128, eight interleaved
 * accumulators); `scipy.integrate.trapezoid(y, x)` is `(d * (y[1:] + y[:-1]) / 2.0).sum()` with `d = diff(x)`.
 * NaN propagates as in NumPy.
 */

const PW_BLOCKSIZE = 128

function pairwise(a: ArrayLike<number>, lo: number, n: number): number {
  if (n < 8) {
    // NumPy starts from -0.0 so that a sum of negative zeros stays -0.0
    let res = -0
    for (let i = 0; i < n; i++) res += a[lo + i]
    return res
  }
  if (n <= PW_BLOCKSIZE) {
    const r = [a[lo], a[lo + 1], a[lo + 2], a[lo + 3], a[lo + 4], a[lo + 5], a[lo + 6], a[lo + 7]]
    let i = 8
    for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) r[k] += a[lo + i + k]
    let res = r[0] + r[1] + (r[2] + r[3]) + (r[4] + r[5] + (r[6] + r[7]))
    for (; i < n; i++) res += a[lo + i]
    return res
  }
  let n2 = Math.floor(n / 2)
  n2 -= n2 % 8
  return pairwise(a, lo, n2) + pairwise(a, lo + n2, n - n2)
}

/** np.sum of a 1-D float64 array. */
export function npSum(a: ArrayLike<number>): number {
  return pairwise(a, 0, a.length)
}

/** np.mean of a 1-D float64 array. */
export function npMean(a: ArrayLike<number>): number {
  return npSum(a) / a.length
}

/** scipy.integrate.trapezoid(y, x) (= numpy.trapezoid). */
export function trapezoid(y: ArrayLike<number>, x: ArrayLike<number>): number {
  const n = y.length
  if (n < 2) return 0
  const terms = new Float64Array(n - 1)
  for (let i = 0; i < n - 1; i++) terms[i] = ((x[i + 1] - x[i]) * (y[i + 1] + y[i])) / 2.0
  return npSum(terms)
}

/** np.max: NaN if any value is NaN (and for an empty array, which NumPy refuses). */
export function npMax(a: ArrayLike<number>): number {
  if (!a.length) return NaN
  let m = -Infinity
  for (let i = 0; i < a.length; i++) {
    const v = a[i]
    if (Number.isNaN(v)) return NaN
    if (v > m) m = v
  }
  return m
}

export function npMin(a: ArrayLike<number>): number {
  if (!a.length) return NaN
  let m = Infinity
  for (let i = 0; i < a.length; i++) {
    const v = a[i]
    if (Number.isNaN(v)) return NaN
    if (v < m) m = v
  }
  return m
}

/** Element-wise sum of the rows of a matrix (np.sum(m, axis=0) on a C-ordered 2-D array adds the rows in order). */
export function sumRows(rows: Float64Array[], n: number): Float64Array {
  const out = new Float64Array(n)
  if (!rows.length) return out
  out.set(rows[0])
  for (let r = 1; r < rows.length; r++) for (let i = 0; i < n; i++) out[i] += rows[r][i]
  return out
}

export const isFiniteAll = (a: ArrayLike<number>) => {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false
  return true
}
