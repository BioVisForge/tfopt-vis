/**
 * Panel registry. Each panel declares the tables/columns it needs, the minimum schema version and its source:
 * the TFOpt function that computes its data and the plotting-audit ids it covers (docs/design/PLOT_AUDIT.md).
 * Panels are enabled by what a bundle contains. (Structure from phoskintime-vis, see NOTICE.)
 */
import type { PanelDef } from './types'

// Panels are added section by section (docs/design/MAPPING.md).
export const PANELS: PanelDef[] = []
