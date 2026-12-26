<script setup lang="ts">
/**
 * 下拉选择：玻璃强度「高」用原库的 GlassSelect（列表与按钮是同一块液态玻璃），
 * 「中 / 关」用自绘的下拉（不用浏览器自带的 <select>）。
 *
 * 用法与原生 select 一致：v-model + options；label 由组件自己渲染。
 */
import { computed, ref, useAttrs, useId, watch } from 'vue'
import { GlassSelect } from '@/components/glass/glass-select'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { toReactAttrs } from './reactAttrs'
import { useAnchoredPopup } from './popup'

export interface GSelectOption {
  value: string
  label: string
  disabled?: boolean
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    options: GSelectOption[]
    label?: string
    placeholder?: string
    disabled?: boolean
    name?: string
  }>(),
  { placeholder: '请选择' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const attrs = useAttrs()
const { high } = useGlass()
const listId = useId()

const rprops = computed(() => ({
  label: props.label ?? '',
  options: props.options,
  value: props.modelValue,
  onValueChange: (value: string | null) => {
    if (value !== null) emit('update:modelValue', value)
  },
  placeholder: props.placeholder,
  disabled: props.disabled,
  name: props.name,
  // 展开 / 收起更快：原库默认的节奏偏慢
  tempo: 'quick',
  ...toReactAttrs(attrs),
  // 原库根节点固定 w-64；没有标签时把空标签的间距也去掉
  className: ['g-select-root', 'w-full!', props.label ? '' : 'gap-0!', attrs.class].filter(Boolean).join(' '),
}))

// —— 降级实现 ——
const popup = ref<HTMLElement>()
const { open, trigger, style, show, hide } = useAnchoredPopup(popup, 'start', true)
const active = ref(-1)

const current = computed(() => props.options.find((option) => option.value === props.modelValue) ?? null)

function openList(): void {
  if (props.disabled || !props.options.length) return
  active.value = Math.max(
    0,
    props.options.findIndex((option) => option.value === props.modelValue),
  )
  show()
}

function choose(index: number): void {
  const option = props.options[index]
  if (!option || option.disabled) return
  emit('update:modelValue', option.value)
  hide()
  trigger.value?.focus()
}

function move(step: number): void {
  const count = props.options.length
  if (!count) return
  let next = active.value
  for (let i = 0; i < count; i++) {
    next = (next + step + count) % count
    if (!props.options[next]?.disabled) break
  }
  active.value = next
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) openList()
    else move(event.key === 'ArrowDown' ? 1 : -1)
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!open.value) openList()
    else choose(active.value)
    return
  }
  if (event.key === 'Escape' || event.key === 'Tab') hide()
}

watch(
  () => props.options,
  () => hide(),
)
</script>

<template>
  <!-- 原库的 GlassSelect 只接受 className，透传属性（data-testid 等）挂在外层 -->
  <div v-if="high" v-bind="attrs" class="g-select">
    <ReactGlass :component="GlassSelect" :rprops="rprops" :slot="false" />
  </div>

  <div v-else v-bind="attrs" class="g-select flex flex-col gap-1.5">
    <span v-if="label" class="g-label">{{ label }}</span>
    <button
      ref="trigger"
      type="button"
      class="g-select-trigger"
      role="combobox"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-controls="listId"
      @click="open ? hide() : openList()"
      @keydown="onKeydown"
    >
      <span class="truncate" :class="current ? '' : 'opacity-50'">{{ current?.label ?? placeholder }}</span>
      <svg class="size-4 shrink-0 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <Teleport to="body">
      <div v-if="open" :id="listId" ref="popup" class="g-popup" role="listbox" :style="style">
        <div
          v-for="(option, index) in options"
          :key="option.value"
          role="option"
          class="g-popup-item"
          :class="{ 'is-active': index === active, 'is-selected': option.value === modelValue }"
          :aria-selected="option.value === modelValue"
          :aria-disabled="option.disabled || undefined"
          @mouseenter="active = index"
          @click="choose(index)"
        >
          {{ option.label }}
        </div>
      </div>
    </Teleport>
  </div>
</template>
