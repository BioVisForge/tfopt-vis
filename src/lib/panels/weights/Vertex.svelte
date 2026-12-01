<script lang="ts">
  /** α = 0 / interior / α = 1 pattern per edge (vertex solutions; audit B8). From kinopt-vis weights/Vertex. */
  import type { PanelProps } from '../types'
  import AlphaMatrix from './AlphaMatrix.svelte'
  let { bundle, report }: PanelProps = $props()
</script>

<AlphaMatrix {bundle} {report} mode="vertex" />
