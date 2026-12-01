import type { Component } from 'svelte'
import type { LoadedBundle } from '../model/bundle'
import type { TikzPreset } from '../tikz/options'

/** Adapted from phoskintime-vis src/lib/panels/types.ts (see NOTICE). */
export interface Requirement {
  table: string
  columns?: string[]
}

/** Where a panel's data and design come from (shown in "About this plot" and the Inspector). */
export interface PanelSource {
  /** The TFOpt function (e.g. tfopt.fitanalysis.regulatory.analyze) that computes the data, if any. */
  fn: string | null
  /** Ids from docs/design/PLOT_AUDIT.md: the former or existing TFOpt plots this panel redraws (A) or the new plot (B). */
  audit: string[]
}

export interface PanelReport {
  /** Rows of the plotted data (CSV export, raw-rows view). */
  rows: Record<string, unknown>[]
  /** Notes shown under the panel. */
  notes: string[]
}

export interface PanelProps {
  bundle: LoadedBundle
  report: PanelReport
}

export type PanelTopic = 'inputs' | 'fit' | 'activity' | 'weights' | 'control' | 'network' | 'starts' | 'diag'

export interface PanelDef {
  id: string
  /** Navigation section (scientific question). */
  topic: PanelTopic
  title: string
  requires: Requirement[]
  arrays?: string[]
  /** Minimum bundle_schema (major.minor). */
  minSchema: string
  source: PanelSource
  /** One or two sentences: what the panel shows and how it is computed. */
  description: string
  /** Tuned defaults of the TikZ export (docs: TikZ export). */
  tikz: TikzPreset
  component: Component<PanelProps>
}

export interface Availability {
  ok: boolean
  reason: string | null
}
