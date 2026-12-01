/**
 * TFOpt's goodness-of-fit bands (tfopt/fitanalysis/helpers/plotter.py:158 `plot_goodness_of_fit`): y = x ± 1.96·SD and
 * ± 2.576·SD, SD = np.std(estimated − observed) over every point (ddof 0). Its outlier labels zip the first gene's
 * points with every gene name; here each target is labelled once, at its own first point outside the 95 % band.
 */
import type { TargetPoint } from './targets'
import { npMean, npSum } from '../resim/numpy'

export const GOF_Z95 = 1.96
export const GOF_Z99 = 2.576

/** SD (ddof 0) of estimated − observed over the points with both values, and the band half-widths. */
export function residualBands(points: TargetPoint[]): { n: number; sd: number; d95: number; d99: number } {
  const d = Float64Array.from(points.filter((p) => p.obs !== null && p.est !== null), (p) => p.est! - p.obs!)
  if (!d.length) return { n: 0, sd: NaN, d95: NaN, d99: NaN }
  const m = npMean(d)
  const sd = Math.sqrt(npSum(d.map((x) => (x - m) ** 2)) / d.length)
  return { n: d.length, sd, d95: GOF_Z95 * sd, d99: GOF_Z99 * sd }
}

/** Each target's first point (in time order) with |estimated − observed| > d95. */
export function outlierLabels(points: TargetPoint[], d95: number): TargetPoint[] {
  const seen = new Set<string>()
  const out: TargetPoint[] = []
  for (const p of [...points].sort((a, b) => a.time - b.time)) {
    if (p.obs === null || p.est === null || seen.has(p.key)) continue
    if (Math.abs(p.est - p.obs) > d95) {
      seen.add(p.key)
      out.push(p)
    }
  }
  return out
}
