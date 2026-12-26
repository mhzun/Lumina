<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AnswerState, SessionItem } from '@/stores/practice'
import { formatAnswer, formatUserAnswer } from '@/utils/aiPrompt'
import { fillBlankStates, parseFillStem, tokenizeFillStem } from '@/utils/fill'
import { DIFFICULTY_TEXT, TYPE_TEXT } from '@/utils/format'
import { renderMarkdown } from '@/utils/markdown'
import GCard from '@/components/glass/bridge/GCard.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import FillStem from '@/components/FillStem.vue'
import OptionGrid from '@/components/OptionGrid.vue'

const props = defineProps<{
  item: SessionItem
  answer: AnswerState | null
  resolveAsset?: (path: string) => string | undefined
}>()

const emit = defineEmits<{ submit: [userAnswer: string, correct?: boolean] }>()

const question = computed(() => props.item.question)
const answered = computed(() => !!props.answer)
const isChoice = computed(() => question.value.type === 'single' || question.value.type === 'multiple' || question.value.type === 'judge')

const stemHtml = computed(() => renderMarkdown(question.value.stem, { resolveAsset: props.resolveAsset }))
/** 题干里没引用、但题目 assets 字段里列出的图片，补在题干下方。 */
const extraAssets = computed(() => (question.value.assets ?? []).filter((path) => !question.value.stem.includes(path)))
const referenceHtml = computed(() => renderMarkdown(formatAnswer(question.value), { inline: true }))

/** 填空题：题干里有占位符就逐空作答，没有就一个输入框。 */
const fill = computed(() => (question.value.type === 'fill' ? parseFillStem(question.value.stem) : null))
const fillHtml = computed(() => {
  if (!fill.value) return ''
  const html = renderMarkdown(tokenizeFillStem(question.value.stem, fill.value.marks), { resolveAsset: props.resolveAsset })
  return html.replace(/@@LUMINA_FILL_(\d+)@@/g, '<span data-fill="$1"></span>')
})
const fillStates = computed<(boolean | null)[]>(() => {
  if (!fill.value) return []
  const states = props.answer ? fillBlankStates(question.value, props.answer.userAnswer) : null
  return fill.value.marks.map((_, index) => states?.[index] ?? null)
})

const fillText = ref('')
const fills = ref<string[]>([])
const revealed = ref(false)
const grid = ref<InstanceType<typeof OptionGrid> | null>(null)

watch(
  () => props.item.key,
  () => {
    // 换题：已作答的题把当时的作答填回去
    const raw = props.answer?.userAnswer ?? ''
    fillText.value = raw
    fills.value = raw ? raw.split(/[;；]/).map((value) => value.trim()) : []
    revealed.value = false
  },
  { immediate: true },
)

const canSubmitFill = computed(() => (fill.value ? fills.value.some((value) => value.trim() !== '') : fillText.value.trim() !== ''))

function submitFill(): void {
  if (props.answer || !canSubmitFill.value) return
  if (fill.value) emit('submit', fills.value.map((value) => value.trim()).join(';'))
  else emit('submit', fillText.value.trim())
}

/** 桌面快捷键 1-4：交给选项网格。 */
function pickByIndex(index: number): void {
  grid.value?.pickByIndex(index)
}

defineExpose({ pickByIndex })
</script>

<template>
  <GCard class="question-card p-5 sm:p-6" data-testid="question-card">
    <div class="flex flex-wrap items-center gap-2">
      <span class="chip chip-accent">{{ TYPE_TEXT[question.type] }}</span>
      <span v-if="question.difficulty" class="chip">{{ DIFFICULTY_TEXT[question.difficulty] }}</span>
      <span v-for="point in question.knowledge ?? []" :key="point" class="chip">{{ point }}</span>
      <span v-if="question.source" class="text-caption text-[var(--ink-faint)]">{{ question.source }}</span>
    </div>

    <!-- 平板 / 桌面：题干与选项左右分栏；手机：上下排 -->
    <div class="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-start">
      <div class="min-w-0">
        <FillStem v-if="fill" :html="fillHtml" :values="fills" :disabled="answered" :states="fillStates" @update:values="fills = $event" @submit="submitFill" />
        <div v-else class="md text-[16px]" data-testid="question-stem" v-html="stemHtml" />
        <img
          v-for="path in extraAssets"
          :key="path"
          :src="resolveAsset?.(path)"
          alt=""
          class="mt-3 max-h-72 w-auto max-w-full rounded-xl object-contain"
        />
      </div>

      <div class="min-w-0">
        <OptionGrid v-if="isChoice" ref="grid" :question="question" :answer="answer" :resolve-asset="resolveAsset" @submit="(value) => emit('submit', value)" />

        <div v-else-if="question.type === 'fill' && fill" class="flex flex-col items-end gap-3">
          <GBtn v-if="!answered" material="tinted" class="bg-[var(--accent)] text-white" :disabled="!canSubmitFill" data-testid="submit-fill" @click="submitFill">
            提交
          </GBtn>
        </div>

        <form v-else-if="question.type === 'fill'" class="flex flex-col gap-3" @submit.prevent="submitFill">
          <input
            v-model="fillText"
            class="g-field"
            :disabled="answered"
            placeholder="输入答案；多个答案用 ; 或 ； 分隔"
            data-testid="fill-input"
            autocomplete="off"
          />
          <div v-if="!answered" class="flex justify-end">
            <GBtn type="submit" material="tinted" class="bg-[var(--accent)] text-white" :disabled="!canSubmitFill" data-testid="submit-fill">
              提交
            </GBtn>
          </div>
        </form>

        <div v-else class="flex flex-col gap-3">
          <GBtn v-if="!revealed && !answered" class="self-start" data-testid="reveal-answer" @click="revealed = true">查看参考答案</GBtn>
          <div v-if="revealed || answered" class="rounded-2xl border border-[var(--line)] p-4">
            <div class="text-caption text-[var(--ink-muted)]">参考答案</div>
            <div class="md mt-1 text-[15px]" v-html="referenceHtml" />
          </div>
          <div v-if="revealed && !answered" class="flex gap-3">
            <GBtn material="tinted" class="bg-emerald-500 text-white" data-testid="self-right" @click="emit('submit', '自评：答对', true)">我答对了</GBtn>
            <GBtn material="tinted" class="bg-red-500 text-white" data-testid="self-wrong" @click="emit('submit', '自评：答错', false)">我答错了</GBtn>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="answer"
      class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-body-sm font-semibold"
      :class="answer.correct ? 'bg-[var(--ok-soft)] text-[var(--ok)]' : 'bg-[var(--bad-soft)] text-[var(--bad)]'"
      data-testid="answer-result"
      :data-correct="answer.correct"
    >
      <span>{{ answer.correct ? '回答正确' : '回答错误' }}</span>
      <span class="font-normal text-[var(--ink)]">你的作答：{{ formatUserAnswer(question, answer.userAnswer) || '（未作答）' }}</span>
      <span v-if="!answer.correct" class="font-normal text-[var(--ink)]">正确答案：{{ formatAnswer(question) }}</span>
    </div>
  </GCard>
</template>
