<script setup lang="ts">
/**
 * 分段控件：玻璃强度「高」用原库的 GlassTabs（选中项是一枚会滑动的玻璃透镜），
 * 「中 / 关」用自绘的滑动选中块（位置量出来写进 translate / width / height，同样有滑动效果）。
 */
import { createElement, type ReactNode } from 'react'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue'
import { GlassTabs } from '@/components/glass/glass-tabs'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'

export interface GTabsOption {
  value: string
  label: string
  /** 图标的 SVG path（24×24 线性图标） */
  icon?: string
  'aria-label'?: string
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    options: GTabsOption[]
    modelValue: string | null
    size?: 'sm' | 'md' | 'lg'
    orientation?: 'horizontal' | 'vertical'
    ariaLabel?: string
    highlightClassName?: string
    /** 每一项等宽铺满 */
    fill?: boolean
  }>(),
  { size: 'md', orientation: 'horizontal', ariaLabel: '选项' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const attrs = useAttrs()
const { high } = useGlass()

function iconOf(option: GTabsOption): ReactNode | undefined {
  if (!option.icon) return undefined
  return createElement(
    'svg',
    { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    createElement('path', { d: option.icon }),
  )
}

const rprops = computed(() => ({
  options: props.options.map((option) => ({
    value: option.value,
    label: option.label,
    icon: iconOf(option),
    'aria-label': option['aria-label'],
  })),
  value: props.modelValue,
  onValueChange: (value: string) => emit('update:modelValue', value),
  'aria-label': props.ariaLabel,
  orientation: props.orientation,
  size: props.size,
  highlightClassName: props.highlightClassName,
  ...toReactAttrs(attrs),
  className: [props.fill ? 'g-tabs-fill' : '', attrs.class].filter(Boolean).join(' '),
}))

// —— 降级实现 ——
const sizes = {
  sm: 'h-7 px-3 text-xs gap-1.5',
  md: 'h-8 px-3.5 text-[13px] gap-1.5',
  lg: 'h-10 px-4 text-sm gap-2',
}

const root = ref<HTMLElement>()
const buttons = ref<(HTMLButtonElement | null)[]>([])
const pill = ref({ x: 0, y: 0, w: 0, h: 0, ready: false })
let observer: ResizeObserver | null = null

function measure(): void {
  const index = props.options.findIndex((option) => option.value === props.modelValue)
  const el = buttons.value[index]
  if (!el) {
    pill.value = { ...pill.value, ready: false }
    return
  }
  pill.value = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, ready: true }
}

onMounted(() => {
  void nextTick(measure)
  if (root.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => measure())
    observer.observe(root.value)
  }
  void document.fonts?.ready.then(measure)
})

onBeforeUnmount(() => observer?.disconnect())

watch(
  () => [props.modelValue, props.options.length, props.size, props.orientation, props.fill] as const,
  () => void nextTick(measure),
)
</script>

<template>
  <ReactGlass v-if="high" :component="GlassTabs" :rprops="rprops" :slot="false" />

  <div
    v-else
    ref="root"
    v-bind="attrs"
    role="radiogroup"
    :aria-label="ariaLabel"
    class="g-tabs"
    :class="[orientation === 'vertical' ? 'flex-col items-stretch rounded-[20px]' : 'items-center rounded-full', fill ? 'g-tabs-fill' : '']"
  >
    <span
      class="g-tab-pill"
      aria-hidden
      :style="{ translate: `${pill.x}px ${pill.y}px`, width: `${pill.w}px`, height: `${pill.h}px`, opacity: pill.ready ? 1 : 0 }"
    />
    <button
      v-for="(option, index) in options"
      :key="option.value"
      :ref="(el) => (buttons[index] = el as HTMLButtonElement | null)"
      type="button"
      role="radio"
      :aria-checked="option.value === modelValue"
      :aria-label="option['aria-label']"
      class="g-tab"
      :class="[sizes[size], option.value === modelValue ? 'is-active' : '']"
      @click="emit('update:modelValue', option.value)"
    >
      <span v-if="option.icon" class="relative inline-flex">
        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden>
          <path :d="option.icon" />
        </svg>
      </span>
      <span v-if="option.label" class="relative">{{ option.label }}</span>
    </button>
  </div>
</template>
