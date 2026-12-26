<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { Switch } from '@/components/glass/controls/Switch'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    disabled?: boolean
    size?: 'sm' | 'md' | 'lg'
    color?: string
  }>(),
  { size: 'md' },
)

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const attrs = useAttrs()
const { high } = useGlass()

const rprops = computed(() => ({
  checked: props.modelValue,
  onChange: (checked: boolean) => emit('update:modelValue', checked),
  // 标签由 Vue 这边自己排版，这里只渲染开关本体
  label: '',
  size: props.size,
  disabled: props.disabled,
  color: props.color,
  ...toReactAttrs(attrs),
}))
</script>

<template>
  <!-- 原库的 Switch 不透传属性（data-testid 等落不到 DOM），挂在外层 -->
  <span v-if="high" v-bind="attrs" class="inline-flex">
    <ReactGlass :component="Switch" :rprops="rprops" :slot="false" />
  </span>
  <button
    v-else
    v-bind="attrs"
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :disabled="disabled"
    class="g-switch"
    :class="[`is-${size}`, modelValue ? 'is-on' : '']"
    @click="emit('update:modelValue', !modelValue)"
  >
    <span class="g-switch-knob" />
  </button>
</template>
