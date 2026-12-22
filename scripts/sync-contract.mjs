// Vendor TFOpt's bundle contract from a local TFOpt clone at a given ref, unchanged, and record its source.
//   node scripts/sync-contract.mjs <path to TFOpt clone> <ref> [--provisional] [--only <version>]
// Reads with `git show <ref>:contracts/tfopt/<version>/…` so the clone's working tree is not touched.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const [repo, ref, ...rest] = process.argv.slice(2)
if (!repo || !ref) throw new Error('usage: node scripts/sync-contract.mjs <TFOpt clone> <ref> [--provisional]')
const provisional = rest.includes('--provisional')
const only = rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : null
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 })
const commit = git('rev-parse', `${ref}^{commit}`).trim()
const versions = [...new Set(git('ls-tree', '-r', '--name-only', commit, 'contracts/tfopt/').split('\n').filter(Boolean).map((p) => p.split('/')[2]))].filter((v) => !only || v === only)
if (!versions.length) throw new Error(`no contract ${only ?? ''} at ${ref}`)
for (const v of versions) {
  const dir = `contracts/tfopt/${v}`
  mkdirSync(dir, { recursive: true })
  for (const f of ['manifest.schema.json', 'tables.json']) writeFileSync(`${dir}/${f}`, git('show', `${commit}:contracts/tfopt/${v}/${f}`))
  writeFileSync(
    `${dir}/SOURCE.md`,
    `# Source of this contract\n\nCopied unchanged from [TFOpt](https://github.com/bibymaths/TFOpt) \`contracts/tfopt/${v}/\` at\n` +
      `\`${ref}\` = \`${commit}\` by \`scripts/sync-contract.mjs\`.\n\n` +
      (provisional
        ? `**Provisional**: copied from an untagged ref; re-vendor it from TFOpt's release tag when it exists\n(\`node scripts/sync-contract.mjs <TFOpt clone> <tag>\`).\n`
        : `Released contract.\n`),
  )
  console.log(`vendored ${dir} from ${ref} (${commit.slice(0, 7)})${provisional ? ', provisional' : ''}`)
}
