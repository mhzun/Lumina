<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { GlassCard } from '@/components/glass/glass-card'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    material?: 'clear' | 'tinted'
    tint?: number
    blur?: number
    live?: boolean
  }>(),
  { material: 'clear' },
)

const attrs = useAttrs()
const { high } = useGlass()

const rprops = computed(() => ({
  material: props.material,
  tint: props.tint,
  blur: props.blur,
  live: props.live,
  ...toReactAttrs(attrs),
}))
</script>

<template>
  <ReactGlass v-if="high" :component="GlassCard" :rprops="rprops"><slot /></ReactGlass>
  <div v-else v-bind="attrs" class="g-surface"><slot /></div>
</template>
