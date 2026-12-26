<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AnswerState } from '@/stores/practice'
import type { Question } from '@/types/models'
import { optionLabel } from '@/utils/aiPrompt'
import { renderMarkdown } from '@/utils/markdown'
import GBtn from '@/components/glass/bridge/GBtn.vue'

const props = defineProps<{
  question: Question
  answer: AnswerState | null
  resolveAsset?: (path: string) => string | undefined
}>()

const emit = defineEmits<{ submit: [userAnswer: string] }>()

const options = computed(() => props.question.options ?? [])
const isMultiple = computed(() => props.question.type === 'multiple')
const answered = computed(() => !!props.answer)

/** 多选题在提交前可以来回选。 */
const picked = ref<string[]>([])
watch(
  () => props.question,
  () => {
    picked.value = []
  },
)

const correctKeys = computed(() => {
  const answer = props.question.answer
  return new Set((Array.isArray(answer) ? answer : [answer]).map((key) => String(key).trim().toUpperCase()))
})

const userKeys = computed(() => {
  const raw = props.answer?.userAnswer ?? ''
  return new Set(
    raw
      .split(/[,，;；、\s/]+/)
      .map((key) => key.trim().toUpperCase())
      .filter(Boolean),
  )
})

type OptionState = 'idle' | 'picked' | 'ok' | 'bad' | 'reveal' | 'dim'

function stateOf(key: string): OptionState {
  const upper = key.toUpperCase()
  if (!answered.value) return picked.value.includes(key) ? 'picked' : 'idle'
  const chosen = userKeys.value.has(upper)
  const right = correctKeys.value.has(upper)
  if (chosen && right) return 'ok'
  if (chosen && !right) return 'bad'
  return right ? 'reveal' : 'dim'
}

const stateClass: Record<OptionState, string> = {
  idle: '',
  picked: 'bg-[var(--accent)]! text-white! border-transparent!',
  ok: 'bg-emerald-500! text-white! border-transparent!',
  bad: 'bg-red-500! text-white! border-transparent!',
  reveal: 'ring-2 ring-emerald-500 text-emerald-700 dark:text-emerald-300',
  dim: 'opacity-55',
}

function labelOf(index: number): string {
  const option = options.value[index]
  return option ? optionLabel(props.question.type, option, options.value) : String(index + 1)
}

const rendered = computed(() =>
  options.value.map((option) => renderMarkdown(option.text, { inline: true, resolveAsset: props.resolveAsset })),
)

function pick(index: number): void {
  const option = options.value[index]
  if (!option || answered.value) return
  if (!isMultiple.value) {
    emit('submit', option.key)
    return
  }
  picked.value = picked.value.includes(option.key) ? picked.value.filter((key) => key !== option.key) : [...picked.value, option.key]
}

function confirm(): void {
  if (!picked.value.length || answered.value) return
  emit('submit', picked.value.join(','))
}

/** 桌面快捷键 1-4 直选。 */
function pickByIndex(index: number): void {
  if (index >= 0 && index < options.value.length) pick(index)
}

defineExpose({ pickByIndex, confirm })
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 等宽网格：同一行的选项同宽同高，题干里有图片 / 公式也不影响对齐 -->
    <div
      class="grid gap-3"
      :class="question.type === 'judge' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'"
      data-testid="option-grid"
    >
      <GBtn
        v-for="(option, index) in options"
        :key="option.key"
        :material="['picked', 'ok', 'bad'].includes(stateOf(option.key)) ? 'tinted' : 'clear'"
        :pull="false"
        size="sm"
        :aria-disabled="answered || undefined"
        class="h-auto! min-h-12 w-full items-start! justify-start! gap-3 rounded-2xl px-3.5 py-3 text-left whitespace-normal!"
        :class="[stateClass[stateOf(option.key)], answered ? 'pointer-events-none' : '']"
        :data-testid="`option-${index}`"
        :data-state="stateOf(option.key)"
        :aria-pressed="stateOf(option.key) === 'picked' || undefined"
        @click="pick(index)"
      >
        <span class="option-key">{{ labelOf(index) }}</span>
        <span class="md flex-1 text-[15px] leading-6" v-html="rendered[index]" />
      </GBtn>
    </div>

    <div v-if="isMultiple && !answered" class="flex justify-end">
      <GBtn material="tinted" class="bg-[var(--accent)] text-white" :disabled="!picked.length" data-testid="submit-multiple" @click="confirm">
        确认提交
      </GBtn>
    </div>
  </div>
</template>
