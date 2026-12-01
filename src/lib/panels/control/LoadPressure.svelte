<script lang="ts">
  import type { PanelProps } from '../types'
  import Load from './Load.svelte'
  let { bundle, report }: PanelProps = $props()
</script>
<Load {bundle} {report} view="pressure" />
