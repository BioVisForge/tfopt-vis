/**
 * SVG drawing of a layout, for the dialog's live preview. It draws the same boxes and positions the
 * LaTeX file uses; TeX is not run, so glyph shapes and fine details differ.
 */
import type { PlotModel } from './model'
import { fraction, SWATCH, type FigureLayout, type PanelLayout } from './layout'
import { barColor, luminance } from './colormaps'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '0')

function body(m: PlotModel, p: PanelLayout, layout: FigureLayout): string {
  const X = (v: number) => p.box.x + (m.x.reverse ? 1 - fraction(m.x, p.x.domain, v) : fraction(m.x, p.x.domain, v)) * p.box.w
  const Y = (v: number) => p.box.y + p.box.h - (m.y.reverse ? 1 - fraction(m.y, p.y.domain, v) : fraction(m.y, p.y.domain, v)) * p.box.h
  const path = (pts: number[][]) => {
    let d = ''
    let pen = false
    for (const q of pts) {
      const x = X(q[0])
      const y = Y(q[1])
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        pen = false
        continue
      }
      d += `${pen ? 'L' : 'M'}${f2(x)} ${f2(y)}`
      pen = true
    }
    return d
  }
  const box = (x1: number, y1: number, x2: number, y2: number, fill: string) => `<rect x="${f2(Math.min(X(x1), X(x2)))}" y="${f2(Math.min(Y(y1), Y(y2)))}" width="${f2(Math.abs(X(x2) - X(x1)))}" height="${f2(Math.abs(Y(y2) - Y(y1)))}" fill="${fill}"/>`
  return m.layers
    .map((l) => {
      switch (l.type) {
        case 'line':
          return `<path d="${path(l.pts)}" fill="none" stroke="${l.color}" stroke-width="${f2(l.width * 0.14)}"/>`
        case 'segments':
          return `<path d="${path(l.rows)}" fill="none" stroke="${l.color}" stroke-width="${f2(l.width * 0.14)}" opacity="${l.opacity}"/>`
        case 'marks':
          return l.pts.slice(0, 2000).filter((q) => q.every(Number.isFinite)).map((q) => `<circle cx="${f2(X(q[0]))}" cy="${f2(Y(q[1]))}" r="${f2(Math.min(2.2, l.size * 0.22))}" fill="${l.mark.endsWith('*') ? l.color : 'none'}" stroke="${l.color}" stroke-width="0.15"/>`).join('')
        case 'area':
          return `<path d="${path(l.pts)}Z" fill="${l.color}" opacity="${l.opacity}"/>`
        case 'rects':
          return l.rects.map((r) => box(r[0], r[1], r[2], r[3], l.color)).join('')
        case 'bars':
          return l.pts.filter((q) => q.every(Number.isFinite)).map((q) => box(m.x.kind === 'log' ? p.x.domain[0] : 0, q[1] - l.barWidth / 2, q[0], q[1] + l.barWidth / 2, l.color)).join('')
        case 'cells':
          return l.cells.slice(0, 5000).map((c) => {
            const bar = m.colorbar
            const fill = c.key !== undefined ? m.legend.find((e) => e.key === c.key)?.color : bar && Number.isFinite(c.value) ? barColor(layout.colormap, bar, c.value) : null
            return fill ? box(c.x - 0.47, c.y - 0.47, c.x + 0.47, c.y + 0.47, fill) : ''
          }).join('')
        default:
          return ''
      }
    })
    .join('')
}

export function previewSvg(models: PlotModel[], layout: FigureLayout): string {
  const parts: string[] = []
  layout.panels.forEach((p, i) => {
    const m = models[i]
    const clip = `tov-tikz-clip-${i}`
    parts.push(`<clipPath id="${clip}"><rect x="${f2(p.box.x - 2)}" y="${f2(p.box.y - 2)}" width="${f2(p.box.w + 4)}" height="${f2(p.box.h + 4)}"/></clipPath>`, `<g clip-path="url(#${clip})">${body(m, p, layout)}</g>`)
    if (m.x.kind !== 'hidden') parts.push(`<rect x="${f2(p.box.x)}" y="${f2(p.box.y)}" width="${f2(p.box.w)}" height="${f2(p.box.h)}" fill="none" stroke="#666" stroke-width="0.15"/>`)
  })
  const bar = layout.colorbar
  if (bar) {
    for (let i = 0; i < 48; i++) {
      const c = barColor(bar.colormap, { min: 0, max: 1, reverse: bar.reverse }, (i + 0.5) / 48)
      const { x, y, w, h } = bar.box
      parts.push(bar.vertical ? `<rect x="${f2(x)}" y="${f2(y + h - ((i + 1) * h) / 48)}" width="${f2(w)}" height="${f2(h / 48 + 0.05)}" fill="${c}"/>` : `<rect x="${f2(x + (i * w) / 48)}" y="${f2(y)}" width="${f2(w / 48 + 0.05)}" height="${f2(h)}" fill="${c}"/>`)
    }
  }
  for (const e of layout.legend.items) parts.push(`<rect x="${f2(e.x + 1)}" y="${f2(e.y - (e.shape === 'line' ? 0.2 : 1.2))}" width="${SWATCH - 1}" height="${e.shape === 'line' ? 0.4 : 2.4}" fill="${e.color}"/>`)
  // every label is drawn inside the polygon the layout checked for it
  for (const l of layout.labels) {
    const [a, b, c, d] = l.poly
    const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
    const along = Math.hypot(b[0] - a[0], b[1] - a[1])
    const across = Math.hypot(d[0] - a[0], d[1] - a[1])
    const cx = (a[0] + c[0]) / 2
    const cy = (a[1] + c[1]) / 2
    // tall boxes are rotated text (y axis and colour bar labels)
    const vertical = across > along * 1.6 && l.text.length > 2
    const w = vertical ? across : along
    const ink = l.kind === 'cell' ? cellInk(models, layout, l.poly) : '#1b1f27'
    parts.push(`<text x="${f2(cx)}" y="${f2(cy)}" font-size="${f2(l.pt * 0.3515)}" text-anchor="middle" dominant-baseline="central" fill="${ink}" textLength="${f2(w)}" lengthAdjust="spacingAndGlyphs" transform="rotate(${f2(vertical ? -90 : angle)} ${f2(cx)} ${f2(cy)})">${esc(l.text.replace(/\$|\\times|[{}^]/g, ''))}</text>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f2(layout.width)} ${f2(layout.height)}" width="${f2(layout.width)}mm" height="${f2(layout.height)}mm" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="Preview of the TikZ figure">${parts.join('')}</svg>`
}

function cellInk(models: PlotModel[], layout: FigureLayout, poly: [number, number][]): string {
  const cx = (poly[0][0] + poly[2][0]) / 2
  const cy = (poly[0][1] + poly[2][1]) / 2
  const i = layout.panels.findIndex((p) => cx >= p.box.x && cx <= p.box.x + p.box.w && cy >= p.box.y && cy <= p.box.y + p.box.h)
  const m = models[i]
  const p = layout.panels[i]
  if (!m?.x.categories || !m.y.categories) return '#1b1f27'
  const col = Math.floor(((cx - p.box.x) / p.box.w) * m.x.categories.length)
  const row = Math.floor(((cy - p.box.y) / p.box.h) * m.y.categories.length)
  for (const l of m.layers) {
    if (l.type !== 'cells') continue
    const c = l.cells.find((c) => c.x === col && c.y === row)
    const bar = m.colorbar
    const fill = c?.key !== undefined ? m.legend.find((e) => e.key === c.key)?.color : c && bar && Number.isFinite(c.value) ? barColor(layout.colormap, bar, c.value) : null
    if (fill) return luminance(fill) > 140 ? '#000' : '#fff'
  }
  return '#1b1f27'
}
