<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { GlassBadge } from '@/components/glass/glass-badge'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{ text: string; tint?: number; speed?: number }>(), {})
const attrs = useAttrs()
const { high } = useGlass()

const rprops = computed(() => ({ children: props.text, tint: props.tint, speed: props.speed, ...toReactAttrs(attrs) }))
</script>

<template>
  <ReactGlass v-if="high" :component="GlassBadge" :rprops="rprops" :slot="false" />
  <span v-else v-bind="attrs" class="g-chip">{{ text }}</span>
</template>
