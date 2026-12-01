/** Text width estimates and label cleaning for the TikZ layout. Widths are for Helvetica / PKV Sans,
 * rounded up, so an estimated non-overlap holds in the compiled PDF too. */
import { tex } from './escape'

/** 1 TeX point in mm */
export const PT = 25.4 / 72.27

const NARROW = new Set([...'ijl.,:;\'|!()[]{}I '])
const SEMI = new Set([...'frt-1/\\"`'])
const WIDE = new Set([...'mwMW@%'])

function em(ch: string): number {
  if (NARROW.has(ch)) return 0.34
  if (SEMI.has(ch)) return 0.46
  if (WIDE.has(ch)) return 0.95
  if (ch >= 'A' && ch <= 'Z') return 0.72
  return 0.6
}

/** Estimated width in mm of `s` at `pt` points. */
export function textWidth(s: string, pt: number): number {
  let w = 0
  for (const ch of s) w += em(ch)
  return w * pt * PT
}

/** Line height (ascender + descender) in mm. */
export const lineHeight = (pt: number) => 1.15 * pt * PT

/** Greedy wrap on spaces so that no line is wider than maxMm (a single long word stays whole). */
export function wrap(s: string, pt: number, maxMm: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w
    if (cur && textWidth(next, pt) > maxMm) {
      out.push(cur)
      cur = w
    } else cur = next
  }
  if (cur) out.push(cur)
  return out.length ? out : ['']
}

/** Shorten names to at most maxMm, keeping head and tail; results stay unique. Returns short → full. */
export function abbreviate(names: string[], pt: number, maxMm: number): { short: string[]; key: [string, string][] } {
  const used = new Set<string>()
  const key: [string, string][] = []
  const short = names.map((full) => {
    if (textWidth(full, pt) <= maxMm) {
      used.add(full)
      return full
    }
    let keep = full.length - 1
    let s = full
    while (keep > 3) {
      const head = Math.ceil(keep * 0.6)
      s = `${full.slice(0, head)}…${full.slice(full.length - (keep - head))}`
      if (textWidth(s, pt) <= maxMm) break
      keep--
    }
    for (let n = 2; used.has(s); n++) s = `${s.replace(/~\d+$/, '')}~${n}`
    used.add(s)
    key.push([s, full])
    return s
  })
  return { short, key }
}

/** Fixed notation in the viewer's own axis labels → LaTeX math. Longest patterns first. */
const SYMBOLS: [RegExp, string][] = [
  [/×10\^(-?\d+)/g, '$\\times 10^{$1}$'],
  [/a_k\(t\)/g, '$a_k(t)$'],
  [/X\(t\)/g, '$X(t)$'],
  [/SS_res\/SS_tot/g, '$\\mathrm{SS_{res}}/\\mathrm{SS_{tot}}$'],
  [/Σ\|β\|/g, '$\\Sigma|\\beta|$'],
  [/\|AUC\|/g, '$|\\mathrm{AUC}|$'],
  [/ΔAUC/g, '$\\Delta$AUC'],
  [/Δpeak/g, '$\\Delta$peak'],
  [/R²/g, '$R^2$'],
  [/\b([ack])_([ik])\b/g, '$$1_$2$'],
  [/\bA_i\b/g, '$A_i$'],
]

/** A title or axis label written by the viewer: symbols and parameters go to math mode. */
export function mathLabel(s: string): string {
  const slots: string[] = []
  let t = s
  for (const [re, to] of SYMBOLS) t = t.replace(re, (...m) => `\u0001${slots.push(to.replace(/\$(\d)/g, (_, i) => String(m[Number(i)]))) - 1}\u0001`)
  return t.split('\u0001').map((part, i) => (i % 2 ? slots[Number(part)] : tex(part))).join('')
}

/** A name from the data (gene, site, kinase): escaped only, never interpreted as math. */
export function nameLabel(s: string): string {
  return tex(s).replace(/…/g, '\\ldots{}')
}
