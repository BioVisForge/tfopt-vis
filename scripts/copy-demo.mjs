// Copy the synthetic bundles (written by TFOpt on its shipped example; no real data) into dist/demo/ so the
// hosted demo can offer them. Adapted from kinopt-vis scripts/copy-demo.mjs (see NOTICE).
import { mkdirSync, copyFileSync, existsSync } from 'node:fs'
mkdirSync('dist/demo', { recursive: true })
const names = ['synthetic', 'synthetic-none', 'synthetic-softplus']
// written by TFOpt 0.3.0 (schema 1.1): <file in dist/demo> from <file in tests/fixtures>
const newer = { 'synthetic-0.3.0': 'v1.1/synthetic-l5' }
const absent = names.filter((n) => !existsSync(`tests/fixtures/${n}.tfopt.zip`))
// the fixtures arrive with the loader (docs/design/MAPPING.md); until then the demo has no bundles
if (absent.length === names.length) console.log('no demo bundles yet (tests/fixtures/ has none)')
else {
  if (absent.length) throw new Error(`demo bundle(s) missing from tests/fixtures/: ${absent.join(', ')}`)
  for (const n of names) copyFileSync(`tests/fixtures/${n}.tfopt.zip`, `dist/demo/${n}.tfopt.zip`)
  for (const [to, from] of Object.entries(newer)) copyFileSync(`tests/fixtures/${from}.tfopt.zip`, `dist/demo/${to}.tfopt.zip`)
  console.log('demo bundles copied to dist/demo/')
}
