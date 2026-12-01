import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { MemorySource } from '../../src/lib/sources/memory'
import { BundleZipSource } from '../../src/lib/sources/zip'

/** Committed fixtures written by TFOpt on its synthetic example (tests/fixtures/make_fixtures.py). */
export const FIX = resolve(__dirname, '../fixtures')

export function fixtureZip(name: string): Uint8Array {
  const p = name.startsWith('variants/') ? `${name}.tfopt.zip` : `${name}.tfopt.zip`
  return new Uint8Array(readFileSync(join(FIX, p)))
}

/** The zip form of a fixture. */
export function zipSource(name: string): BundleZipSource {
  return new BundleZipSource(`${name.replace(/^variants\//, '')}.tfopt.zip`, fixtureZip(name))
}

/** The same fixture as a folder (unzipped in memory, with its top folder). */
export function folderSource(name: string, extraTop = ''): MemorySource {
  const files = unzipSync(fixtureZip(name))
  const out: Record<string, Uint8Array> = {}
  for (const [k, v] of Object.entries(files)) if (!k.endsWith('/')) out[extraTop + k] = v
  return new MemorySource(name, out)
}
