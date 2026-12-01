/** Colour maps for the TikZ export (see docs/design/TIKZ_EXPORT.md). Stops are evenly spaced RGB. */
export const COLORMAPS = {
  viridis: ['#440154', '#482878', '#3e4a89', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'],
  cividis: ['#00224e', '#233b6c', '#434e6c', '#5f636e', '#7d7c78', '#9b9476', '#bcaf6f', '#decb5e', '#fee838'],
  grey: ['#f7f7f7', '#bdbdbd', '#737373', '#252525'],
  blueorange: ['#08306b', '#2171b5', '#9ecae1', '#f7f7f7', '#fdd49e', '#f59e42', '#d97706'],
  rdbu: ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b'],
} as const
export type ColormapName = keyof typeof COLORMAPS

export const DIVERGING: ColormapName[] = ['blueorange', 'rdbu']
export const SEQUENTIAL: ColormapName[] = ['viridis', 'cividis', 'grey']

export function sample(name: ColormapName, t: number): string {
  const s = COLORMAPS[name]
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (s.length - 1)
  const i = Math.min(s.length - 2, Math.floor(x))
  const f = x - i
  const c = (h: string, k: number) => parseInt(h.slice(1 + 2 * k, 3 + 2 * k), 16)
  return '#' + [0, 1, 2].map((k) => Math.round(c(s[i], k) * (1 - f) + c(s[i + 1], k) * f).toString(16).padStart(2, '0')).join('')
}

export function luminance(hex: string): number {
  const v = parseInt(hex.slice(1), 16)
  return 0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)
}

/** Greyscale-safe companions to colour for categorical series. */
export const DASHES = ['solid', 'dashed', 'densely dotted', 'dash dot', 'densely dashed', 'loosely dashed', 'dash dot dot', 'dotted']
export const MARKS = ['*', 'square*', 'triangle*', 'diamond*', 'pentagon*', 'o', 'square', 'triangle']

/** Colour of a value on a figure's colour bar. */
export function barColor(name: ColormapName, bar: { min: number; max: number; reverse?: boolean }, v: number): string {
  const t = (v - bar.min) / (bar.max - bar.min || 1)
  return sample(name, bar.reverse ? 1 - t : t)
}
