<script setup lang="ts">
/**
 * 带占位符的填空题干：题干按 Markdown / LaTeX 渲染，标记处换成逐空的输入框。
 * 输入框是渲染完 HTML 后插进 DOM 的（v-html 里的内容 Vue 不接管），值与状态由这里同步回去。
 */
import { onMounted, onUpdated, ref, watch } from 'vue'

const props = defineProps<{
  /** 题干 HTML，占位符处是 <span data-fill="n"></span> */
  html: string
  values: string[]
  disabled: boolean
  /** 每一空的判分结果：true 对 / false 错 / null 未判 */
  states: (boolean | null)[]
}>()

const emit = defineEmits<{ 'update:values': [values: string[]]; submit: [] }>()

const root = ref<HTMLElement>()
const inputs: HTMLInputElement[] = []

function mountInputs(): void {
  inputs.length = 0
  if (!root.value) return
  for (const marker of root.value.querySelectorAll<HTMLElement>('[data-fill]')) {
    const index = Number(marker.dataset.fill)
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'fill-blank'
    input.autocomplete = 'off'
    input.dataset.testid = `fill-${index}`
    input.placeholder = `第 ${index + 1} 空`
    input.addEventListener('input', () => {
      const next = props.values.slice()
      next[index] = input.value
      emit('update:values', next)
    })
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      emit('submit')
    })
    marker.replaceWith(input)
    inputs[index] = input
  }
  syncInputs()
}

function syncInputs(): void {
  inputs.forEach((input, index) => {
    if (!input) return
    const value = props.values[index] ?? ''
    if (input.value !== value) input.value = value
    input.disabled = props.disabled
    input.classList.toggle('is-ok', props.states[index] === true)
    input.classList.toggle('is-bad', props.states[index] === false)
  })
}

onMounted(mountInputs)

onUpdated(() => {
  // 题干换了：HTML 重新渲染，标记又出现了，重新装输入框；否则只是同步值与状态
  if (root.value?.querySelector('[data-fill]')) mountInputs()
  else syncInputs()
})

watch(() => [props.values, props.disabled, props.states], syncInputs, { deep: true })
</script>

<template>
  <div ref="root" class="md text-[16px]" data-testid="question-stem" v-html="html" />
</template>
