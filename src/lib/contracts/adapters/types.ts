import type { BundleMeta } from '../../model/types'

export interface VendoredContract {
  /** Directory under contracts/tfopt/ whose schema and tables.json validate the bundle. */
  contract: string
  /** True while the vendored contract is not from a TFOpt release tag (see contracts/tfopt/<v>/SOURCE.md); shown as a notice. */
  provisional: boolean
}

/**
 * A version adapter maps one upstream bundle_schema major version onto the internal model.
 * A new upstream major means a new adapter file, registered in adapters/index.ts; panels and
 * the model do not change. (Adapted from phoskintime-vis, see NOTICE.)
 */
export interface VersionAdapter {
  id: string
  major: number
  /** Highest minor this adapter was written against. Newer minors load with a notice. */
  maxKnownMinor: number
  /** The vendored contract of a minor (a minor above maxKnownMinor: the newest known one). */
  contractFor(minor: number): VendoredContract
  toMeta(manifest: Record<string, any>): BundleMeta
}
