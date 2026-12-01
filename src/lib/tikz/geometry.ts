/** Data geometry helpers of the TikZ export. */
/** Largest-triangle-three-buckets downsampling (only when the user enables it). */
export function lttb(xs: number[], ys: number[], n: number): number[] {
  const L = xs.length
  if (n >= L || n < 3) return xs.map((_, i) => i)
  const out = [0]
  const every = (L - 2) / (n - 2)
  let a = 0
  for (let i = 0; i < n - 2; i++) {
    const s0 = Math.floor((i + 1) * every) + 1
    const s1 = Math.min(Math.floor((i + 2) * every) + 1, L)
    let ax = 0
    let ay = 0
    for (let j = s0; j < s1; j++) {
      ax += xs[j]
      ay += ys[j]
    }
    ax /= Math.max(1, s1 - s0)
    ay /= Math.max(1, s1 - s0)
    const r0 = Math.floor(i * every) + 1
    const r1 = Math.floor((i + 1) * every) + 1
    let best = r0
    let bestA = -1
    for (let j = r0; j < r1; j++) {
      const area = Math.abs((xs[a] - ax) * (ys[j] - ys[a]) - (xs[a] - xs[j]) * (ay - ys[a]))
      if (area > bestA) {
        bestA = area
        best = j
      }
    }
    out.push(best)
    a = best
  }
  out.push(L - 1)
  return out
}

/** Positive / negative polygons between y1 and y2 (sign changes interpolated linearly, as on screen). */
export function differencePolygons(xs: number[], y1: number[], y2: number[]): { sign: 1 | -1; pts: [number, number][] }[] {
  const out: { sign: 1 | -1; pts: [number, number][] }[] = []
  let cur: { sign: 1 | -1; top: [number, number][]; bot: [number, number][] } | null = null
  const close = () => {
    if (cur && cur.top.length > 1) out.push({ sign: cur.sign, pts: [...cur.top, ...cur.bot.reverse()] })
    cur = null
  }
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    const a = y1[i]
    const b = y2[i]
    if (![x, a, b].every(Number.isFinite)) {
      close()
      continue
    }
    const s: 1 | -1 = b >= a ? 1 : -1
    if (cur && cur.sign !== s) {
      // interpolate the crossing between i-1 and i
      const xp = xs[i - 1]
      const dp = y2[i - 1] - y1[i - 1]
      const dc = b - a
      const t = dp / (dp - dc)
      const xc = xp + t * (x - xp)
      const yc = y1[i - 1] + t * (a - y1[i - 1])
      cur.top.push([xc, yc])
      cur.bot.push([xc, yc])
      close()
      cur = { sign: s, top: [[xc, yc]], bot: [[xc, yc]] }
    }
    cur ??= { sign: s, top: [], bot: [] }
    cur.top.push([x, b])
    cur.bot.push([x, a])
  }
  close()
  return out
}
