/**
 * Small dense linear algebra for the β-split panel (ms-beta-split): the cyclic Jacobi eigen-solver for symmetric
 * matrices and an orthonormal basis of the sum-zero subspace. Matrices are arrays of rows; sizes are the number of
 * components of one TF (a handful), so the O(k³) sweeps cost nothing.
 */

export interface Eigen {
  /** Eigenvalues, ascending. */
  values: number[]
  /** vectors[m] is the unit eigenvector of values[m]. */
  vectors: number[][]
}

/** Eigen-decomposition of a symmetric matrix by cyclic Jacobi rotations (converges quadratically). */
export function jacobiEigen(a: number[][], tol = 1e-15, maxSweeps = 100): Eigen {
  const n = a.length
  const A = a.map((r) => [...r])
  for (let i = 0; i < n; i++) if (A[i].length !== n) throw new Error('jacobiEigen: matrix is not square')
  // V accumulates the rotations: columns are the eigenvectors
  const V: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)))
  const scale = Math.max(1e-300, ...A.flatMap((r) => r.map(Math.abs)))
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let off = 0
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q]
    if (Math.sqrt(off) <= tol * scale) break
    for (let p = 0; p < n - 1; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = A[p][q]
        if (apq === 0) continue
        const theta = (A[q][q] - A[p][p]) / (2 * apq)
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1), s = t * c
        for (let k = 0; k < n; k++) {
          const akp = A[k][p], akq = A[k][q]
          A[k][p] = c * akp - s * akq
          A[k][q] = s * akp + c * akq
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k], aqk = A[q][k]
          A[p][k] = c * apk - s * aqk
          A[q][k] = s * apk + c * aqk
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p], vkq = V[k][q]
          V[k][p] = c * vkp - s * vkq
          V[k][q] = s * vkp + c * vkq
        }
      }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => A[i][i] - A[j][j])
  return { values: order.map((i) => A[i][i]), vectors: order.map((i) => V.map((row) => row[i])) }
}

/**
 * Orthonormal basis of the vectors of length k whose entries sum to zero (the Helmert basis): k − 1 vectors,
 * each orthogonal to (1, …, 1). Moving β along them keeps Σβ, as TFOpt's constraint Σ_s β_is = 1 requires.
 */
export function sumZeroBasis(k: number): number[][] {
  return Array.from({ length: Math.max(0, k - 1) }, (_, m0) => {
    const m = m0 + 1
    const d = Math.sqrt(m * (m + 1))
    return Array.from({ length: k }, (_, i) => (i < m ? 1 / d : i === m ? -m / d : 0))
  })
}

/** Qᵀ H Q for a basis given as rows (Q's columns). */
export function project(h: number[][], basis: number[][]): number[][] {
  const hq = basis.map((q) => h.map((row) => row.reduce((s, v, j) => s + v * q[j], 0)))
  return basis.map((qi) => hq.map((hqj) => qi.reduce((s, v, k) => s + v * hqj[k], 0)))
}
