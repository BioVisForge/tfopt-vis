import { composeSvg, FitError, type Composed } from './compose'
import { renderOffscreen, type ExportTarget, type Rendered } from './render'
import { checkCanvasSize, physChunk, pngPixelSize, textChunk, withChunks } from './png'
import { exportFilename, provenanceText, LAYOUT_PX_PER_MM, type ExportSettings, type Provenance } from './settings'
import { fontBase64, FONT_FAMILY } from './fonts'
import { resolveOptions } from '../tikz/options'
import { restrictionText } from '../derive/provenance'
import { NO_NAMES } from '../model/names'
import type { LoadedBundle } from '../model/bundle'
import { toCsv } from '../transforms/table'
import { span, spanAsync } from '../perf/spans'
import { panelViews, viewCaption } from '../plot/zoom/views'

export type Format = 'png' | 'pdf' | 'svg' | 'csv' | 'tikz'
export const FORMATS: Format[] = ['png', 'pdf', 'svg', 'csv', 'tikz']

export interface ExportFile {
  name: string
  data: Uint8Array
  mime: string
}

export function provenanceOf(t: ExportTarget): Provenance {
  return { bundleIds: t.bundleIds, commits: t.commits, unverified: !!t.unverified, restrictions: t.restrictions, panelId: t.id, viewerVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev', exportDate: new Date().toISOString() }
}

export function rasterNote(r: Rendered, dpi: number): string[] {
  const layers = [...r.host.querySelectorAll('[data-raster-layer]')]
  if (!layers.length) return []
  const n = layers.reduce((s, l) => s + Number(l.getAttribute('data-raster-elements') ?? 0), 0)
  return [`Data layer rasterised at ${dpi} dpi (${n.toLocaleString('en')} points exceed the vector limit); axes, text and legend are vector.`]
}

function compose(t: ExportTarget, r: Rendered, s: ExportSettings, embedFont = true): Composed {
  return span('export compose', t.id, () => composeSvg(r.figure, s, { title: t.title, caption: t.caption, provenance: provenanceOf(t), notes: [...rasterNote(r, s.dpi), ...viewNote(t, s)] }, embedFont))
}

/** "Export current view": the caption states the ranges shown (nothing when no plot is zoomed). */
export function viewNote(t: ExportTarget, s: ExportSettings): string[] {
  if (s.view !== 'current') return []
  const all = panelViews(t.panelId ?? t.id)
  const c = viewCaption(t.zoomKeys ? new Map([...all].filter(([k]) => t.zoomKeys!.includes(k))) : all)
  return c ? [c] : []
}

const enc = (s: string) => new TextEncoder().encode(s)

export async function svgToPng(c: Composed, s: ExportSettings, prov: Provenance): Promise<Uint8Array> {
  const { width, height } = pngPixelSize(c.widthMm, c.heightMm, s.dpi)
  const err = checkCanvasSize(width, height)
  if (err) throw new Error(err)
  const url = URL.createObjectURL(new Blob([c.svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('could not rasterise the export SVG'))
      img.src = url
    })
    await img.decode().catch(() => {})
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(`The browser could not allocate a ${width} × ${height} canvas.`)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    // vector SVG drawn straight at target pixels: no bitmap is upscaled
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    if (!blob) throw new Error(`The browser could not encode a ${width} × ${height} PNG.`)
    const png = new Uint8Array(await blob.arrayBuffer())
    return withChunks(png, [
      physChunk(s.dpi),
      textChunk('Title', `${prov.panelId}`),
      textChunk('bundle_id', prov.bundleIds.join(' vs ')),
      textChunk('producer', prov.commits.join(' vs ')),
      ...(prov.unverified ? [textChunk('integrity', 'UNVERIFIED: a source bundle failed its integrity checks')] : []),
      ...(prov.restrictions?.length ? [textChunk('Copyright', restrictionText(prov.restrictions)!)] : []),
      textChunk('panel_id', prov.panelId),
      textChunk('Software', `tfopt-vis ${prov.viewerVersion}`),
      textChunk('Comment', provenanceText(prov)),
    ])
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function svgToPdf(c: Composed, t: ExportTarget, prov: Provenance): Promise<Uint8Array> {
  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')])
  const doc = new jsPDF({ unit: 'mm', format: [c.widthMm, c.heightMm], orientation: c.widthMm > c.heightMm ? 'landscape' : 'portrait', compress: true })
  doc.addFileToVFS('PKVSans-Regular.ttf', fontBase64.regular)
  doc.addFont('PKVSans-Regular.ttf', FONT_FAMILY, 'normal')
  doc.addFileToVFS('PKVSans-Bold.ttf', fontBase64.bold)
  doc.addFont('PKVSans-Bold.ttf', FONT_FAMILY, 'bold')
  doc.setFont(FONT_FAMILY, 'normal')
  const el = new DOMParser().parseFromString(c.svg, 'image/svg+xml').documentElement as unknown as SVGSVGElement
  // svg2pdf resolves styles with the element in a document
  el.setAttribute('style', 'position:absolute;left:-30000px')
  document.body.appendChild(el)
  try {
    await (doc as any).svg(el, { x: 0, y: 0, width: c.widthMm, height: c.heightMm })
  } finally {
    el.remove()
  }
  doc.setProperties({
    title: `${prov.unverified ? 'UNVERIFIED ' : ''}${t.title} (${prov.panelId})`,
    subject: provenanceText(prov),
    keywords: `bundle_id=${prov.bundleIds.join(',')}; producer=${prov.commits.join(',')}; panel_id=${prov.panelId}; viewer=${prov.viewerVersion}${prov.unverified ? '; integrity=UNVERIFIED' : ''}`,
    creator: `tfopt-vis ${prov.viewerVersion}`,
  })
  return new Uint8Array(doc.output('arraybuffer'))
}

/** The provenance line inside the SVG file, so that it is there without the footer too (as in PNG and PDF). */
export function withMetadata(svg: string, prov: Provenance): string {
  const text = provenanceText(prov).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return svg.replace('<defs>', () => `<metadata>${text}</metadata><defs>`)
}

/** The plotted rows, with the gene symbol beside every id. */
function csvRows(t: ExportTarget, r: Rendered) {
  const rows = t.report?.rows.length ? t.report.rows : r.report.rows
  return namesOf(t).rows(rows)
}

const namesOf = (t: ExportTarget) => (t.props.bundle as LoadedBundle | undefined)?.names ?? NO_NAMES

export function csvWithHeader(t: ExportTarget, prov: Provenance, rows: Record<string, unknown>[]): string {
  const cols = rows.length ? Object.keys(rows[0]) : []
  const header = [
    ...(prov.unverified ? ['# UNVERIFIED: a source bundle failed its integrity checks and was opened unverified'] : []),
    `# tfopt-vis export: ${t.title}`,
    ...(prov.restrictions?.length ? [`# ${restrictionText(prov.restrictions)}`] : []),
    `# panel_id: ${prov.panelId}`,
    `# bundle_id: ${prov.bundleIds.join(' vs ')}`,
    `# producer: ${prov.commits.join(' vs ')}`,
    `# viewer_version: ${prov.viewerVersion}`,
    `# export_date: ${prov.exportDate}`,
    `# definition: ${t.caption.replace(/\n/g, ' ')}`,
    `# units: ${cols.map((c) => `${c}=${t.units?.[c] ?? ''}`).join('; ')}`,
    `# empty field = null (missing value, never zero)`,
  ]
  return header.join('\n') + '\n' + toCsv(rows, cols)
}

/** Export one target in one format. TikZ is delegated to the tikz module. */
export async function exportTarget(t: ExportTarget, fmt: Format, s: ExportSettings): Promise<ExportFile> {
  let reserve = 0
  for (let attempt = 0; ; attempt++) {
    try {
      return await renderAs(t, fmt, { ...s, fitReservePx: reserve })
    } catch (e) {
      // "next width preset": render again, drawing the plots narrower by what still sticks out
      if (!(e instanceof FitError) || !s.fitReflow || attempt >= 2) throw e
      reserve += e.issues[0].overPx + 2
      // more than 40 % of the page for labels would leave no readable plot: report it instead
      if (reserve > 0.4 * s.widthMm * LAYOUT_PX_PER_MM) throw e
    }
  }
}

async function renderAs(t: ExportTarget, fmt: Format, s: ExportSettings): Promise<ExportFile> {
  const prov = provenanceOf(t)
  const name = (ext: string) => exportFilename(t.id, t.bundleIds, ext)
  const r = await spanAsync('export render', t.id, () => renderOffscreen(t, s))
  try {
    if (fmt === 'csv') return { name: name('csv'), data: enc(csvWithHeader(t, prov, csvRows(t, r))), mime: 'text/csv' }
    if (fmt === 'svg') return { name: name('svg'), data: enc(withMetadata(compose(t, r, s, s.svgEmbedFont).svg, prov)), mime: 'image/svg+xml' }
    if (fmt === 'png') {
      const c = compose(t, r, s, true)
      return { name: name('png'), data: await spanAsync('export encode', 'png', () => svgToPng(c, s, prov)), mime: 'image/png' }
    }
    if (fmt === 'pdf') {
      const c = compose(t, r, s, false)
      return { name: name('pdf'), data: await spanAsync('export encode', 'pdf', () => svgToPdf(c, t, prov)), mime: 'application/pdf' }
    }
    // TikZ: its own layout engine fits the labels, so the SVG fit-to-width check does not apply
    const { tikzZip } = await import('../tikz/zip')
    return { name: name('zip').replace(/\.zip$/, '_tikz.zip'), data: tikzZip(t, r, resolveOptions(t.tikz, s.tikz), t.tikz, prov, namesOf(t)), mime: 'application/zip' }
  } finally {
    r.destroy()
  }
}

/** Composed SVG + rendered figure for tests and galleries. */
export async function composeTarget(t: ExportTarget, s: ExportSettings) {
  const r = await renderOffscreen(t, s)
  try {
    return compose(t, r, s, true)
  } finally {
    r.destroy()
  }
}
