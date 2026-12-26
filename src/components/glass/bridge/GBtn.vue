<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { GlassButton } from '@/components/glass/glass-button'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    material?: 'clear' | 'tinted'
    size?: 'sm' | 'md' | 'lg' | 'xl'
    tint?: number
    pull?: boolean
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { material: 'clear', size: 'md', pull: true, type: 'button' },
)

const attrs = useAttrs()
const { high } = useGlass()

const rprops = computed(() => ({
  material: props.material,
  size: props.size,
  tint: props.tint,
  pull: props.pull,
  disabled: props.disabled,
  type: props.type,
  ...toReactAttrs(attrs),
}))

/** 降级时与原库同一套尺寸与外观。 */
const sizes = {
  sm: 'h-8 gap-1.5 px-4 text-[13px]',
  md: 'h-10 gap-2 px-5 text-sm',
  lg: 'h-12 gap-2 px-6 text-[15px]',
  xl: 'h-16 gap-2.5 px-8 text-lg',
}
</script>

<template>
  <ReactGlass v-if="high" :component="GlassButton" :rprops="rprops"><slot /></ReactGlass>
  <button v-else v-bind="attrs" :type="type" :disabled="disabled" class="g-btn" :class="sizes[size]">
    <slot />
  </button>
</template>
