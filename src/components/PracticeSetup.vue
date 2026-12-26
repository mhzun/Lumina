<script setup lang="ts">
import { computed } from 'vue'
import type { Bank, MemoryScope, PracticeConfig, PracticeMode } from '@/types/models'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'
import GSwitch from '@/components/glass/bridge/GSwitch.vue'
import GTabs from '@/components/glass/bridge/GTabs.vue'

const props = defineProps<{
  config: PracticeConfig
  banks: Bank[]
  poolCount: number
  busy: boolean
  /** 记忆模式的今日计划：到期复习 / 新学 / 生词本 */
  memoryPlan?: { due: number; fresh: number; hard: number }
}>()
const emit = defineEmits<{ 'update:config': [config: PracticeConfig]; start: [] }>()

const modes = [
  { value: 'sequential', label: '顺序' },
  { value: 'random', label: '随机' },
  { value: 'wrong', label: '错题' },
  { value: 'favorite', label: '收藏' },
  { value: 'memory', label: '记忆' },
]

const counts = [
  { value: '0', label: '全部' },
  { value: '10', label: '10 题' },
  { value: '20', label: '20 题' },
  { value: '30', label: '30 题' },
  { value: '50', label: '50 题' },
  { value: '100', label: '100 题' },
]

const times = [
  { value: '0', label: '不限时' },
  { value: '30', label: '30 秒 / 题' },
  { value: '60', label: '60 秒 / 题' },
  { value: '90', label: '90 秒 / 题' },
  { value: '120', label: '120 秒 / 题' },
]

const scopes = [
  { value: 'plan', label: '今日计划' },
  { value: 'hard', label: '生词本' },
  { value: 'all', label: '全部' },
]

// 错题 / 收藏 / 记忆可以跨题库；记忆模式是卡片翻面，没有限时与选项打乱
const isMemory = computed(() => props.config.mode === 'memory')
const crossBank = computed(() => props.config.mode === 'wrong' || props.config.mode === 'favorite' || isMemory.value)

const bankOptions = computed(() => [
  ...(crossBank.value ? [{ value: '', label: '全部题库' }] : []),
  ...props.banks.map((bank) => ({ value: bank.id, label: `${bank.name}（${bank.questionCount} 题）` })),
])

function patch(partial: Partial<PracticeConfig>): void {
  emit('update:config', { ...props.config, ...partial })
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- 模式切换固定放得下（不设横向滚动）：玻璃透镜的画布比控件大，带滚动容器时会把整行撑成可滑动 -->
    <GTabs
      :model-value="config.mode"
      :options="modes"
      aria-label="练习模式"
      size="lg"
      fill
      data-testid="mode-tabs"
      @update:model-value="(value) => patch({ mode: value as PracticeMode })"
    />

    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <GSelect
        :model-value="config.bankId ?? ''"
        :options="bankOptions"
        label="题库"
        data-testid="setup-bank"
        @update:model-value="(value) => patch({ bankId: value || null })"
      />
      <GSelect
        v-if="isMemory"
        :model-value="config.memoryScope ?? 'plan'"
        :options="scopes"
        label="学习内容"
        data-testid="setup-scope"
        @update:model-value="(value) => patch({ memoryScope: value as MemoryScope })"
      />
      <GSelect
        v-else
        :model-value="String(config.count)"
        :options="counts"
        label="题量"
        data-testid="setup-count"
        @update:model-value="(value) => patch({ count: Number(value) })"
      />
      <GSelect
        v-if="!isMemory"
        :model-value="String(config.timed)"
        :options="times"
        label="限时"
        data-testid="setup-timed"
        @update:model-value="(value) => patch({ timed: Number(value) })"
      />
    </div>

    <div v-if="!isMemory" class="flex flex-wrap gap-x-8 gap-y-3">
      <div class="flex items-center gap-3">
        <GSwitch :model-value="config.shuffleOptions" data-testid="setup-shuffle" @update:model-value="(value) => patch({ shuffleOptions: value })" />
        <span class="text-body-sm">打乱选项</span>
      </div>
      <div class="flex items-center gap-3">
        <GSwitch :model-value="config.showExplanation" data-testid="setup-explain" @update:model-value="(value) => patch({ showExplanation: value })" />
        <span class="text-body-sm">显示解析</span>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <span v-if="isMemory" class="text-body-sm text-[var(--ink-muted)]" data-testid="pool-count">
        待复习 {{ memoryPlan?.due ?? 0 }} · 新学 {{ memoryPlan?.fresh ?? 0 }} · 生词本 {{ memoryPlan?.hard ?? 0 }}
      </span>
      <span v-else class="text-body-sm text-[var(--ink-muted)]" data-testid="pool-count">当前可练 {{ poolCount }} 题</span>
      <GBtn
        size="lg"
        material="tinted"
        class="bg-[var(--accent)] text-white"
        :disabled="busy || poolCount === 0"
        data-testid="start-practice"
        @click="emit('start')"
      >
        {{ busy ? '正在抽题…' : '开始练习' }}
      </GBtn>
    </div>
  </div>
</template>
