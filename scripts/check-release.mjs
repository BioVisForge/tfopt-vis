// Release gate run by publish.yml (and by hand): everything that names a version agrees with the tag, the changelog
// and the release notes exist, and the vendored contract comes from a TFOpt release tag (not provisional).
//   node scripts/check-release.mjs v0.1.0
import { readFileSync, existsSync, readdirSync } from 'node:fs'

const tag = process.argv[2]
if (!/^v\d+\.\d+\.\d+(-[\w.]+)?$/.test(tag ?? '')) throw new Error(`usage: check-release.mjs vX.Y.Z (got ${tag})`)
const v = tag.slice(1)
const problems = []
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
if (pkg.version !== v) problems.push(`package.json version ${pkg.version}`)
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
if (lock.version !== v || lock.packages?.['']?.version !== v) problems.push(`package-lock.json version ${lock.version}`)
const cff = readFileSync('CITATION.cff', 'utf8')
if (!new RegExp(`^version: "?${v.replace(/\./g, '\\.')}"?$`, 'm').test(cff)) problems.push('CITATION.cff version')
const zen = JSON.parse(readFileSync('.zenodo.json', 'utf8'))
if (zen.version !== v) problems.push(`.zenodo.json version ${zen.version}`)
if (!readFileSync('CHANGELOG.md', 'utf8').includes(`## [${v}]`)) problems.push(`CHANGELOG.md has no ## [${v}] section`)
const notes = `release-notes/${tag}.md`
if (!existsSync(notes)) problems.push(`${notes} is missing`)
else if (/TODO|TBD/.test(readFileSync(notes, 'utf8'))) problems.push(`${notes} still has TODO/TBD`)
for (const c of readdirSync('contracts/tfopt', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const src = readFileSync(`contracts/tfopt/${c}/SOURCE.md`, 'utf8')
  if (/provisional/i.test(src) || !/`v\d+\.\d+\.\d+`/.test(src)) problems.push(`contracts/tfopt/${c} is not vendored from a TFOpt release tag`)
}
if (/provisional: true/.test(readFileSync('src/lib/contracts/adapters/v1.ts', 'utf8'))) problems.push('the v1 adapter still has a provisional contract')
if (problems.length) {
  console.error(`release ${tag} is not consistent:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log(`release ${tag}: versions, changelog, release notes and contract agree`)
