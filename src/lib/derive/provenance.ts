/** Provenance facts shown in several places: licence limits of the network, and settings without folder names. */
import type { LoadedBundle } from '../model/bundle'
import type { BundleMeta } from '../model/types'

/** Limits the network's licences put on sharing (schema 1.1), repeated in every figure, CSV and report export. */
export function restrictions(m: BundleMeta): string[] {
  return [...(m.network?.nonCommercial ? ['non-commercial use only'] : []), ...(m.network?.noRedistribution ? ['no redistribution'] : [])]
}

/** One line for exports; null without restrictions. */
export function restrictionText(r: string[] | undefined): string | null {
  return r?.length ? `Network licence: ${r.join(', ')}` : null
}

/** Comment lines for the CSV files that do not go through the panel export: unverified data and licence limits. */
export function csvMarks(b: LoadedBundle | null | undefined): string {
  const limits = b ? restrictionText(restrictions(b.meta)) : null
  return `${b && !b.verified ? '# UNVERIFIED: the source bundle failed its integrity checks and was opened unverified\n' : ''}${limits ? `# ${limits}\n` : ''}`
}

/** An absolute path as its last part: TFOpt can record the folders of the machine it ran on. Other values as they are. */
export function shownSetting(v: unknown): unknown {
  if (typeof v !== 'string' || !/^(\/|~|\\\\|[A-Za-z]:[\\/])/.test(v)) return v
  const parts = v.split(/[\\/]+/).filter(Boolean)
  return parts.length > 1 ? `…/${parts[parts.length - 1]}` : v
}
