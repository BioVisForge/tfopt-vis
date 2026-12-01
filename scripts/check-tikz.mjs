// Compile every exported figure in test-results/tikz-matrix with pdflatex and lualatex, then check the PDFs:
// page size = computed figure size + border, smallest font >= 6 pt, and the probe points (values read from the
// bundle) appear at their coordinates. TeX Live is a CI tool here, not a dependency of the viewer.
import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { pageFacts } from './pdf-facts.mjs'

const run = promisify(execFile)
const args = process.argv.slice(2)
// --allow-no-probes: only until the first panels exist (their exports carry the probe points)
const allowNoProbes = args.includes('--allow-no-probes')
const ROOT = resolve(args.filter((a) => !a.startsWith('--'))[0] ?? 'test-results/tikz-matrix')
const ENGINES = {
  pdflatex: '\\pdfcompresslevel=0 \\pdfobjcompresslevel=0 \\input',
  lualatex: '\\pdfvariable compresslevel=0 \\pdfvariable objcompresslevel=0 \\input',
}
const BP = 72 / 25.4 // PDF units per mm
const MIN_BP = 6 * (72 / 72.27) - 0.02

const dirs = []
const walk = (d) => {
  const names = readdirSync(d)
  if (names.includes('check.json')) return dirs.push(d)
  for (const n of names) if (statSync(join(d, n)).isDirectory()) walk(join(d, n))
}
walk(ROOT)
if (!dirs.length) throw new Error(`nothing to compile in ${ROOT}`)

const failures = []
let compiled = 0
let probed = 0
async function check(dir, engine) {
  const c = JSON.parse(readFileSync(join(dir, 'check.json'), 'utf8'))
  const where = `${dir.slice(ROOT.length + 1)} [${engine}]`
  // the standalone file loads PKV Sans from ./fonts/, as in the exported zip
  mkdirSync(join(dir, 'fonts'), { recursive: true })
  for (const f of ['PKVSans-Regular.ttf', 'PKVSans-Bold.ttf']) copyFileSync(resolve('src/assets/fonts', f), join(dir, 'fonts', f))
  const compile = () => run(engine, ['-halt-on-error', '-interaction=nonstopmode', `-jobname=${engine}`, `${ENGINES[engine]}{${c.tex}}`], { cwd: dir, timeout: 180_000, maxBuffer: 64e6 })
  try {
    try {
      await compile()
    } catch (e) {
      // parallel lualatex runs can race on luaotfload's font database ("font … cannot be found"): retry once
      if (engine !== 'lualatex' || !/cannot be found/.test(String(e.stdout ?? ''))) throw e
      await compile()
    }
  } catch (e) {
    const log = String(e.stdout ?? e.message)
    failures.push(`${where}: did not compile\n${log.slice(log.indexOf('\n!'), log.indexOf('\n!') + 600)}`)
    return
  }
  compiled++
  const facts = pageFacts(readFileSync(join(dir, `${engine}.pdf`)))
  const border = 1 * BP // standalone border=1mm
  const w = c.width * BP + 2 * border
  const h = c.height * BP + 2 * border
  if (Math.abs(facts.width - w) > 1.5 || Math.abs(facts.height - h) > 1.5) failures.push(`${where}: page ${facts.width.toFixed(1)} x ${facts.height.toFixed(1)} bp, layout says ${w.toFixed(1)} x ${h.toFixed(1)}`)
  if (!facts.fontSizes.length) failures.push(`${where}: no text found in the PDF`)
  else if (Math.min(...facts.fontSizes) < MIN_BP) failures.push(`${where}: font of ${Math.min(...facts.fontSizes).toFixed(2)} bp (< 6 pt)`)
  for (const [x, y] of c.points) {
    const px = border + x * BP
    const py = facts.height - border - y * BP
    const d = Math.min(...facts.points.map((p) => Math.hypot(p[0] - px, p[1] - py)))
    if (!(d <= 0.6)) failures.push(`${where}: data point expected at (${px.toFixed(1)}, ${py.toFixed(1)}) bp; nearest drawn vertex is ${d.toFixed(2)} bp away`)
    else probed++
  }
}

const queue = dirs.flatMap((d) => Object.keys(ENGINES).map((e) => [d, e]))
// one lualatex run alone first, so luaotfload builds its font database before the parallel runs read it
const first = queue.findIndex(([, e]) => e === 'lualatex')
if (first >= 0) await check(...queue.splice(first, 1)[0])
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  for (let job = queue.pop(); job; job = queue.pop()) await check(...job)
}))

console.log(`${compiled} PDFs from ${dirs.length} figures; ${probed} data points found at their coordinates; ${failures.length} failures`)
if (failures.length) {
  console.error(failures.slice(0, 30).join('\n'))
  process.exit(1)
}
if (!probed && !allowNoProbes) {
  console.error('no data point was checked')
  process.exit(1)
}
