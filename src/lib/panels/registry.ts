/**
 * Panel registry. Each panel declares the tables/columns it needs, the minimum schema version and its source:
 * the TFOpt function that computes its data and the plotting-audit ids it covers (docs/design/PLOT_AUDIT.md).
 * Panels are enabled by what a bundle contains. The definitions live with each section (panels/<section>/index.ts).
 * (Structure from kinopt-vis, see NOTICE.)
 */
import type { PanelDef } from './types'
import { PANELS_INPUTS } from './inputs/index'
import { PANELS_FIT } from './fit/index'
import { PANELS_ACTIVITY } from './activity/index'
import { PANELS_WEIGHTS } from './weights/index'
import { PANELS_CONTROL } from './control/index'
import { PANELS_NETWORK } from './network/index'
import { PANELS_STARTS } from './starts/index'
import { PANELS_DIAG } from './diag/index'

export const PANELS: PanelDef[] = [
  ...PANELS_INPUTS,
  ...PANELS_FIT,
  ...PANELS_ACTIVITY,
  ...PANELS_WEIGHTS,
  ...PANELS_CONTROL,
  ...PANELS_NETWORK,
  ...PANELS_STARTS,
  ...PANELS_DIAG,
]
