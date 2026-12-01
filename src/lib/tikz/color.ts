/** CSS colour → #rrggbb. */
const NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', gray: '#808080', grey: '#808080', skyblue: '#87ceeb', orange: '#ffa500', green: '#008000', coral: '#ff7f50', lightcoral: '#f08080', dodgerblue: '#1e90ff', lightblue: '#add8e6', blue: '#0000ff', purple: '#800080', none: 'none',
}
let ctx2d: CanvasRenderingContext2D | null = null
let varScope: Element | null = null
/** CSS variables (theme tokens) resolve against this element: the export root (print theme). */
export function setVarScope(el: Element | null) {
  varScope = el
}
export function cssToHex(c: string): string | null {
  const v = /^var\((--[A-Za-z0-9-]+)\)$/.exec(c.trim())
  if (v) {
    const el = varScope ?? (typeof document !== 'undefined' ? document.documentElement : null)
    const r = el ? getComputedStyle(el).getPropertyValue(v[1]).trim() : ''
    return r ? cssToHex(r) : '#1b1f27'
  }
  const s = c.trim().toLowerCase()
  if (s === 'none' || s === 'transparent') return null
  if (/^#[0-9a-f]{6}$/.test(s)) return s
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map((x) => x + x).join('')
  if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(0, 7)
  if (s in NAMED) return NAMED[s]
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(s)
  if (m) return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
  if (typeof document !== 'undefined') {
    ctx2d ??= document.createElement('canvas').getContext('2d')
    if (ctx2d) {
      // an invalid colour leaves fillStyle unchanged: detect it with a sentinel
      ctx2d.fillStyle = '#010203'
      ctx2d.fillStyle = s
      const r = String(ctx2d.fillStyle)
      if (r === '#010203') return null
      if (r.startsWith('#')) return r
      return cssToHex(r)
    }
  }
  return null
}
