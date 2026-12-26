<script setup lang="ts">
import { computed, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { useBankStore } from '@/stores/bank'
import { usePracticeStore } from '@/stores/practice'
import { useSettingsStore } from '@/stores/settings'
import { keyOf, useWrongbookStore } from '@/stores/wrongbook'
import type { PracticeConfig } from '@/types/models'
import type { QuestionRow } from '@/repositories/types'
import { formatUserAnswer } from '@/utils/aiPrompt'
import { formatRelative, plainSummary, TYPE_TEXT } from '@/utils/format'
import { formatNextReview } from '@/utils/srs'
import { saveFile } from '@/utils/platform'
import { notify } from '@/utils/notify'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'
import GSwitch from '@/components/glass/bridge/GSwitch.vue'

const router = useRouter()
const wrongbook = useWrongbookStore()
const bank = useBankStore()
const practice = usePracticeStore()
const settings = useSettingsStore()

onActivated(async () => {
  // 每次回到这一页都重读一遍：练习里刚答错的题已经写库，这里把题目正文一起载入
  await wrongbook.load()
})

const bankOptions = computed(() => [{ value: 'all', label: '全部题库' }, ...bank.banks.map((item) => ({ value: item.id, label: item.name }))])
const knowledgeOptions = computed(() => [{ value: 'all', label: '全部知识点' }, ...wrongbook.knowledgeOptions.map((point) => ({ value: point, label: point }))])
const minWrongOptions = [
  { value: '0', label: '不限' },
  { value: '2', label: '至少 2 次' },
  { value: '3', label: '至少 3 次' },
  { value: '5', label: '至少 5 次' },
]
const daysOptions = [
  { value: '0', label: '不限' },
  { value: '1', label: '今天' },
  { value: '7', label: '最近 7 天' },
  { value: '30', label: '最近 30 天' },
]

const rows = computed(() =>
  wrongbook.filtered
    .map((entry) => ({
      entry,
      question: wrongbook.questions[keyOf(entry.bankId, entry.questionId)],
      bank: bank.banks.find((item) => item.id === entry.bankId),
    }))
    .filter((row): row is { entry: (typeof wrongbook.entries)[number]; question: QuestionRow; bank: (typeof bank.banks)[number] | undefined } => !!row.question),
)

function baseConfig(): PracticeConfig {
  const filter = wrongbook.filter
  return {
    mode: 'wrong',
    bankId: filter.bankId === 'all' ? null : filter.bankId,
    count: 0,
    shuffleOptions: settings.settings.defaultShuffleOptions,
    timed: settings.settings.defaultTimed,
    showExplanation: settings.settings.defaultShowExplanation,
  }
}

async function startFrom(questions: QuestionRow[]): Promise<void> {
  const ok = await practice.startFromRows(questions, baseConfig())
  if (!ok) {
    notify('没有可重做的题', 'info')
    return
  }
  await router.push('/practice')
}

async function remove(question: QuestionRow): Promise<void> {
  await wrongbook.remove([{ bankId: question.bankId, questionId: question.id }])
  notify('已移出错题本', 'info')
}

async function exportAll(): Promise<void> {
  const ok = await saveFile(`错题本-${new Date().toISOString().slice(0, 10)}.json`, wrongbook.exportJson())
  if (ok) notify('已导出错题本', 'success')
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-title font-semibold">错题本</h1>
        <p class="text-body-sm text-[var(--ink-muted)]">
          共 {{ wrongbook.entries.length }} 题<template v-if="wrongbook.dueCount">，其中 <strong class="text-[var(--bad)]" data-testid="due-count">{{ wrongbook.dueCount }}</strong> 题到复习时间</template>
        </p>
      </div>
      <div class="flex gap-2">
        <GBtn size="sm" :disabled="!rows.length" data-testid="wrong-export" @click="exportAll">导出</GBtn>
        <GBtn size="sm" material="tinted" class="bg-[var(--accent)] text-white" :disabled="!rows.length" data-testid="wrong-redo" @click="startFrom(rows.map((row) => row.question))">
          重做筛选结果
        </GBtn>
      </div>
    </header>

    <GCard class="p-5" data-testid="wrong-filters">
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GSelect v-model="wrongbook.filter.bankId" :options="bankOptions" label="题库" data-testid="filter-bank" />
        <GSelect v-model="wrongbook.filter.knowledge" :options="knowledgeOptions" label="知识点" data-testid="filter-knowledge" />
        <GSelect
          :model-value="String(wrongbook.filter.minWrong)"
          :options="minWrongOptions"
          label="错误次数"
          data-testid="filter-min-wrong"
          @update:model-value="(value) => (wrongbook.filter.minWrong = Number(value))"
        />
        <GSelect
          :model-value="String(wrongbook.filter.days)"
          :options="daysOptions"
          label="最近错误时间"
          data-testid="filter-days"
          @update:model-value="(value) => (wrongbook.filter.days = Number(value))"
        />
      </div>
      <div class="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        <label class="flex items-center gap-3">
          <GSwitch v-model="wrongbook.filter.showResolved" data-testid="filter-resolved" />
          <span class="text-body-sm">显示已掌握</span>
        </label>
        <label class="flex items-center gap-3">
          <GSwitch v-model="wrongbook.filter.dueOnly" data-testid="filter-due" />
          <span class="text-body-sm">只看到期复习</span>
        </label>
      </div>
    </GCard>

    <div v-if="!rows.length" class="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-body-sm text-[var(--ink-muted)]" data-testid="wrong-empty">
      没有符合条件的错题。答错的题会自动进入这里，并按错误次数安排复习。
    </div>

    <div v-else class="flex flex-col gap-3" data-testid="wrong-list">
      <GCard
        v-for="row in rows"
        :key="keyOf(row.entry.bankId, row.entry.questionId)"
        class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
        :data-testid="`wrong-${row.entry.questionId}`"
        :data-wrong-count="row.entry.wrongCount"
        :data-review-level="row.entry.reviewLevel"
      >
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="chip chip-accent">{{ TYPE_TEXT[row.question.type] }}</span>
            <span class="chip" data-testid="wrong-count-chip">错 {{ row.entry.wrongCount }} 次</span>
            <span class="chip">{{ formatNextReview(row.entry) }}</span>
            <span v-if="row.entry.resolved" class="chip text-[var(--ok)]">已掌握</span>
            <span v-if="row.bank" class="text-caption text-[var(--ink-faint)]">{{ row.bank.name }}</span>
          </div>
          <p class="mt-2 line-clamp-2 text-body-sm">{{ plainSummary(row.question, 120) }}</p>
          <p class="mt-1 text-caption text-[var(--ink-muted)]">
            最近错误：{{ formatRelative(row.entry.lastWrongAt) }} · 所选错误答案：{{ formatUserAnswer(row.question, row.entry.lastAnswer) || '（未作答）' }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2">
          <GBtn size="sm" :data-testid="`redo-${row.entry.questionId}`" @click="startFrom([row.question])">重做</GBtn>
          <GBtn size="sm" :data-testid="`remove-${row.entry.questionId}`" @click="remove(row.question)">移除</GBtn>
        </div>
      </GCard>
    </div>
  </div>
</template>
