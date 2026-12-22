<!-- Wrapper as the generated ones (see index.ts), plus names: ids in the text channel are drawn as gene symbols. -->
<script lang="ts">
  import { Text as Mark } from 'svelteplot'
  import { getNames, registerMark } from './context'

  let given: Record<string, any> = $props()
  const names = getNames()
  const drawn = $derived.by(() => {
    const n = names(), t = given.text
    if (n.empty || t === undefined) return given
    const read = typeof t === 'function' ? t : (d: any) => (d && typeof d === 'object' && t in d ? d[t] : t)
    return { ...given, text: (d: any, i: number) => { const v = read(d, i); return typeof v === 'string' ? n.text(v) : v } }
  })
  registerMark('Text', () => drawn)
</script>

<Mark {...drawn as any} />
