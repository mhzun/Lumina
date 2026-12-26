<script setup lang="ts">
import { computed } from 'vue'
import type { AnswerState } from '@/stores/practice'
import type { Question } from '@/types/models'
import { renderMarkdown } from '@/utils/markdown'
import GCard from '@/components/glass/bridge/GCard.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'

const props = defineProps<{
  question: Question
  answer: AnswerState | null
  /** 练习配置里的「显示解析」；关掉时只留「问 AI 要解析」 */
  showExplanation: boolean
  resolveAsset?: (path: string) => string | undefined
}>()

const emit = defineEmits<{ askAi: [] }>()

const hasExplanation = computed(() => !!props.question.explanation?.trim())
const showText = computed(() => hasExplanation.value && props.showExplanation)
const html = computed(() => renderMarkdown(props.question.explanation, { resolveAsset: props.resolveAsset }))
</script>

<template>
  <!-- 解析区只在作答后出现：「问 AI 要解析」的提示词里带着参考答案，提前看到就等于抄答案 -->
  <GCard v-if="answer" class="p-5" data-testid="explain-panel">
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-body font-semibold">解析</h3>
      <GBtn size="sm" data-testid="ask-ai" @click="emit('askAi')">问 AI 要解析</GBtn>
    </div>

    <div v-if="showText" class="md mt-3 text-[15px]" data-testid="explanation-text" v-html="html" />
    <p v-else-if="hasExplanation" class="mt-3 text-body-sm text-[var(--ink-muted)]">本次练习已关闭「显示解析」。</p>
    <p v-else class="mt-3 text-body-sm text-[var(--ink-muted)]" data-testid="no-explanation">题库没有这道题的解析。</p>
  </GCard>
</template>
