<script setup lang="ts">
import { computed, onActivated } from 'vue'
import { useMemoryStore } from '@/stores/memory'
import { useSettingsStore } from '@/stores/settings'
import { useStatsStore } from '@/stores/stats'
import { percent } from '@/utils/format'
import TrendChart from '@/components/TrendChart.vue'
import GCard from '@/components/glass/bridge/GCard.vue'

const stats = useStatsStore()
const settings = useSettingsStore()
const memory = useMemoryStore()

onActivated(async () => {
  await Promise.all([stats.load(), memory.load()])
})

const weak = computed(() => stats.weakKnowledge(settings.settings.weakTopN))
const maxWrong = computed(() => weak.value[0]?.wrong ?? 1)
const forecast = computed(() => memory.forecast(15))
const forecastMax = computed(() => Math.max(1, ...forecast.value.map((day) => day.count)))
const stageMax = computed(() => Math.max(1, ...memory.stageDistribution))
</script>

<template>
  <div class="flex flex-col gap-5">
    <header>
      <h1 class="text-title font-semibold">统计</h1>
      <p class="text-body-sm text-[var(--ink-muted)]">今日与累计练习量、正确率趋势、薄弱知识点。</p>
    </header>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <GCard class="p-4" data-testid="stat-today">
        <div class="text-caption text-[var(--ink-muted)]">今日练习</div>
        <div class="mt-1 text-title font-semibold" data-testid="today-count">{{ stats.todayCount }}</div>
        <div class="text-caption text-[var(--ink-faint)]">正确率 {{ percent(stats.todayCorrect, stats.todayCount) }}</div>
      </GCard>
      <GCard class="p-4" data-testid="stat-total">
        <div class="text-caption text-[var(--ink-muted)]">累计练习</div>
        <div class="mt-1 text-title font-semibold" data-testid="total-count">{{ stats.totalCount }}</div>
        <div class="text-caption text-[var(--ink-faint)]">正确率 {{ percent(stats.totalCorrect, stats.totalCount) }}</div>
      </GCard>
      <GCard class="p-4">
        <div class="text-caption text-[var(--ink-muted)]">今日答对</div>
        <div class="mt-1 text-title font-semibold">{{ stats.todayCorrect }}</div>
        <div class="text-caption text-[var(--ink-faint)]">题</div>
      </GCard>
      <GCard class="p-4">
        <div class="text-caption text-[var(--ink-muted)]">累计答对</div>
        <div class="mt-1 text-title font-semibold">{{ stats.totalCorrect }}</div>
        <div class="text-caption text-[var(--ink-faint)]">题</div>
      </GCard>
    </div>

    <GCard class="p-5" data-testid="trend-card">
      <h2 class="mb-3 text-body font-semibold">最近 14 天正确率</h2>
      <TrendChart :points="stats.trend" />
    </GCard>

    <!-- 记忆（艾宾浩斯遗忘曲线） -->
    <GCard class="flex flex-col gap-4 p-5" data-testid="memory-stats">
      <h2 class="text-body font-semibold">记忆</h2>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-caption text-[var(--ink-muted)]">平均记忆持久度</div>
          <div class="font-display mt-1 text-2xl leading-none" data-testid="memory-avg-retention">{{ memory.averageRetention }}%</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-caption text-[var(--ink-muted)]">待复习</div>
          <div class="font-display mt-1 text-2xl leading-none" data-testid="memory-due">{{ memory.dueCount }}</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-caption text-[var(--ink-muted)]">生词本</div>
          <div class="font-display mt-1 text-2xl leading-none" data-testid="memory-hard">{{ memory.hardCount }}</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-caption text-[var(--ink-muted)]">已斩</div>
          <div class="font-display mt-1 text-2xl leading-none" data-testid="memory-mastered">{{ memory.masteredCount }}</div>
        </div>
      </div>

      <div>
        <div class="mb-2 text-caption text-[var(--ink-muted)]">未来 15 天复习量</div>
        <div class="flex h-24 items-end gap-1" data-testid="memory-forecast">
          <div v-for="day in forecast" :key="day.label" class="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div class="w-full rounded-t-md bg-[var(--accent)]" :style="{ height: `${Math.max(day.count ? 4 : 0, (day.count / forecastMax) * 72)}px` }" :title="`${day.label}：${day.count} 题`" />
            <span class="w-full truncate text-center text-[10px] text-[var(--ink-faint)]">{{ day.label }}</span>
          </div>
        </div>
      </div>

      <div>
        <div class="mb-2 text-caption text-[var(--ink-muted)]">记忆阶段分布（0 = 还没记住，9 = 全部复习点通过）</div>
        <div class="flex h-16 items-end gap-1" data-testid="memory-stages">
          <div v-for="(count, level) in memory.stageDistribution" :key="level" class="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div class="w-full rounded-t-md bg-[var(--ok)]" :style="{ height: `${Math.max(count ? 4 : 0, (count / stageMax) * 44)}px` }" :title="`第 ${level} 阶段：${count} 题`" />
            <span class="text-[10px] text-[var(--ink-faint)]">{{ level }}</span>
          </div>
        </div>
      </div>
    </GCard>

    <GCard class="p-5" data-testid="weak-card">
      <h2 class="mb-3 text-body font-semibold">薄弱知识点 Top {{ settings.settings.weakTopN }}</h2>
      <p v-if="!weak.length" class="text-body-sm text-[var(--ink-muted)]">还没有答错的知识点。</p>
      <ul v-else class="flex flex-col gap-3">
        <li v-for="item in weak" :key="item.name" class="flex flex-col gap-1" :data-testid="`weak-${item.name}`">
          <div class="flex items-center justify-between gap-3 text-body-sm">
            <span class="truncate font-medium">{{ item.name }}</span>
            <span class="shrink-0 text-caption text-[var(--ink-muted)]">错 {{ item.wrong }} / {{ item.total }} · {{ percent(item.wrong, item.total) }}</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]">
            <div class="h-full rounded-full bg-[var(--bad)]" :style="{ width: `${(item.wrong / maxWrong) * 100}%` }" />
          </div>
        </li>
      </ul>
    </GCard>
  </div>
</template>
