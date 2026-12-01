import { validators } from './generated/index'
import { adapterFor, supportedMajors } from './adapters/index'
import { parseVersion } from './version'
import type { BundleMeta } from '../model/types'

/** Adapted from phoskintime-vis src/lib/contracts/index.ts (see NOTICE). */
export class ContractError extends Error {
  constructor(
    message: string,
    readonly kind: 'unsupported-version' | 'invalid-manifest' | 'unreadable' | 'missing-core',
    readonly details: string[] = [],
  ) {
    super(message)
  }
}

export interface ContractResult {
  meta: BundleMeta
  contract: string
  provisional: boolean
  notices: string[]
}

/** Check a parsed manifest against the vendored schema for its version and adapt it. */
export function applyContract(manifest: unknown): ContractResult {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new ContractError('manifest.json is not a JSON object.', 'unreadable')
  const m = manifest as Record<string, any>
  if (typeof m.bundle_schema !== 'string')
    throw new ContractError(`manifest.json "bundle_schema" must be a string such as "1.0" (found ${JSON.stringify(m.bundle_schema)}).`, 'invalid-manifest')
  const v = parseVersion(m.bundle_schema)
  if (!v) throw new ContractError(`manifest.json has no valid "bundle_schema" (found ${JSON.stringify(m.bundle_schema)}).`, 'invalid-manifest')
  const adapter = adapterFor(v.major)
  if (!adapter) {
    throw new ContractError(
      `Unsupported bundle schema ${v.raw}. This viewer supports major version(s) ${supportedMajors().join(', ')}.x. ` +
        `Open it with a newer tfopt-vis release, or re-export the bundle with a schema this viewer supports.`,
      'unsupported-version',
    )
  }
  const validate = validators[adapter.contract] as ((d: unknown) => boolean) & { errors?: { instancePath: string; message?: string }[] | null }
  if (!validate) throw new ContractError(`No vendored schema for contract ${adapter.contract}.`, 'invalid-manifest')
  const notices: string[] = []
  // The schema pins bundle_schema to its own version. Within a major, newer minors only add (contract rule), so a
  // newer minor is validated against the known schema with the version replaced, and unknown parts are ignored.
  const newer = v.minor > adapter.maxKnownMinor
  const subject = newer ? { ...m, bundle_schema: adapter.contract } : m
  if (!validate(subject)) {
    const details = (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`.trim())
    throw new ContractError(`manifest.json does not match bundle schema ${adapter.contract}.`, 'invalid-manifest', details)
  }
  if (newer) notices.push(`Bundle schema ${v.raw} is newer than this viewer knows (${v.major}.${adapter.maxKnownMinor}); unknown tables and columns are ignored or shown as raw data.`)
  if (adapter.provisional) notices.push(`Validated against the provisional contract ${adapter.contract} (not from a TFOpt release tag).`)
  return { meta: adapter.toMeta(m), contract: adapter.contract, provisional: adapter.provisional, notices }
}
