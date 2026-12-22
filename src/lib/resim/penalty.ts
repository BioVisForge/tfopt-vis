/**
 * The scale of the β penalty of losses 5 and 6. TFOpt 0.3.0 (loss_version 2) multiplies the penalty by penalty_scale, the
 * mean over the targets of the variance over time of the observed series (tfopt/local/objfn/minfn.py), and records both in
 * provenance/run_config.json (`loss`) and provenance/diagnostics.json. Earlier runs record no loss_version: scale 1.
 * It depends on the observed data only, so what-if edits do not change it.
 */
import type { LoadedBundle } from '../model/bundle'

export interface Penalty {
  /** null: none recorded (TFOpt before 0.3.0). */
  lossVersion: number | null
  /** null: not known, so the penalty and the objective cannot be computed (see `reason`). */
  scale: number | null
  reason: string | null
}

export const hasPenalty = (lossType: number) => lossType === 5 || lossType === 6

const FILES = ['provenance/run_config.json', 'provenance/diagnostics.json'] as const

/** loss_version and penalty_scale as recorded; null when neither file can be read. */
export async function recordedLoss(b: LoadedBundle): Promise<{ version: unknown; scale: unknown } | null> {
  let read = false
  for (const path of FILES) {
    if (!b.fileEntry(path)) continue
    try {
      const j = await b.json<Record<string, any>>(path)
      read = true
      const loss = path === FILES[0] ? j.loss : j
      if (loss?.loss_version !== undefined && loss.loss_version !== null) return { version: loss.loss_version, scale: loss.penalty_scale }
    } catch {
      // unreadable: the other file has the same record
    }
  }
  return read ? { version: null, scale: null } : null
}

export async function loadPenalty(b: LoadedBundle, lossType: number): Promise<Penalty> {
  const rec = await recordedLoss(b)
  const lossVersion = typeof rec?.version === 'number' ? rec.version : null
  const ok = (scale: number): Penalty => ({ lossVersion, scale, reason: null })
  const unknown = (reason: string): Penalty => ({ lossVersion, scale: null, reason: `The penalty of loss ${lossType} cannot be computed: ${reason}.` })
  if (!hasPenalty(lossType)) return ok(1)
  if (!rec) return b.contract === '1.0' ? ok(1) : unknown(`${FILES.join(' and ')} are missing or unreadable, so its scale is not known`)
  if (rec.version === null || rec.version === 1) return ok(1)
  if (rec.version !== 2) return unknown(`this viewer does not know loss_version ${String(rec.version)}`)
  if (typeof rec.scale === 'number' && Number.isFinite(rec.scale) && rec.scale >= 0) return ok(rec.scale)
  return unknown('the run records loss_version 2 without a valid penalty_scale')
}
