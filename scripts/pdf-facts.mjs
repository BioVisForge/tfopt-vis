// Minimal reader of an uncompressed, single-page PDF written by pdfTeX or LuaTeX: page size, the effective
// size of every font used (Tf × text matrix × CTM) and every path vertex in page coordinates.
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
const apply = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]]

export function pageFacts(buffer) {
  const text = buffer.toString('latin1')
  const box = /\/MediaBox\s*\[\s*([\d.+-]+)\s+([\d.+-]+)\s+([\d.+-]+)\s+([\d.+-]+)\s*\]/.exec(text)
  const contents = /\/Contents\s+(\d+)\s+0\s+R/.exec(text)
  if (!box || !contents) throw new Error('PDF without MediaBox or page contents (is it compressed?)')
  const obj = new RegExp(`(?:^|\\n)${contents[1]} 0 obj[\\s\\S]*?stream\\r?\\n([\\s\\S]*?)endstream`).exec(text)
  if (!obj) throw new Error('page content stream not found')
  // drop strings (they may contain operator-like text)
  const body = obj[1].replace(/\((?:\\.|[^\\)])*\)/g, '()').replace(/<[0-9A-Fa-f\s]*>/g, '()')
  const fontSizes = []
  const points = []
  let ctm = [1, 0, 0, 1, 0, 0]
  let tm = [1, 0, 0, 1, 0, 0]
  let size = 0
  const stack = []
  let args = []
  for (const tok of body.split(/[\s[\]]+/)) {
    if (!tok) continue
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      args.push(Number(tok))
      continue
    }
    if (tok.startsWith('/') || tok === '()') continue
    const n = args.slice(-6)
    if (tok === 'q') stack.push(ctm)
    else if (tok === 'Q') ctm = stack.pop() ?? ctm
    else if (tok === 'cm') {
      ctm = mul(n, ctm)
      // marks are drawn around an origin moved to the data point
      points.push([ctm[4], ctm[5]])
    } else if (tok === 'BT') tm = [1, 0, 0, 1, 0, 0]
    else if (tok === 'Tm') tm = n
    else if (tok === 'Tf') size = args[args.length - 1]
    else if (tok === 'Tj' || tok === 'TJ') {
      const m = mul(tm, ctm)
      fontSizes.push(size * Math.hypot(m[2], m[3]))
    } else if (tok === 'm' || tok === 'l') points.push(apply(ctm, ...args.slice(-2)))
    else if (tok === 'c') points.push(apply(ctm, ...args.slice(-2)))
    else if (tok === 're') {
      const [x, y, w, h] = args.slice(-4)
      for (const p of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) points.push(apply(ctm, ...p))
    }
    args = []
  }
  return { width: Number(box[3]) - Number(box[1]), height: Number(box[4]) - Number(box[2]), fontSizes, points }
}
