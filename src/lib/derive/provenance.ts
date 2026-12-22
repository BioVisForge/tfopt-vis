/** Provenance facts shown in several places: licence limits of the network, and settings without folder names. */
import type { BundleMeta } from '../model/types'

/** Limits the network's licences put on sharing (schema 1.1), repeated in every export. */
export function restrictions(m: BundleMeta): string[] {
  return [...(m.network?.nonCommercial ? ['non-commercial use only'] : []), ...(m.network?.noRedistribution ? ['no redistribution'] : [])]
}

/** One line for exports; null without restrictions. */
export function restrictionText(r: string[] | undefined): string | null {
  return r?.length ? `Network licence: ${r.join(', ')}` : null
}

/** An absolute path as its last part: TFOpt can record the folders of the machine it ran on. Other values as they are. */
export function shownSetting(v: unknown): unknown {
  if (typeof v !== 'string' || !/^(\/|~|\\\\|[A-Za-z]:[\\/])/.test(v)) return v
  const parts = v.split(/[\\/]+/).filter(Boolean)
  return parts.length > 1 ? `…/${parts[parts.length - 1]}` : v
}
