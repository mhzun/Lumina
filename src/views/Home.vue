<script setup lang="ts">
import { computed, onActivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getRepo } from '@/repositories'
import { useBankStore } from '@/stores/bank'
import { useMemoryStore } from '@/stores/memory'
import { usePracticeStore } from '@/stores/practice'
import { useSettingsStore } from '@/stores/settings'
import { useStatsStore } from '@/stores/stats'
import { useWrongbookStore } from '@/stores/wrongbook'
import { percent } from '@/utils/format'
import TrendChart from '@/components/TrendChart.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'

const router = useRouter()
const stats = useStatsStore()
const settings = useSettingsStore()
const wrongbook = useWrongbookStore()
const bank = useBankStore()
const practice = usePracticeStore()
const memory = useMemoryStore()

const favorites = ref(0)

onActivated(async () => {
  await Promise.all([stats.load(), wrongbook.load(), memory.load()])
  favorites.value = (await (await getRepo()).listAllQuestions()).filter((row) => row.favorite).length
})

const goal = computed(() => Math.max(1, settings.settings.dailyGoal))
const progress = computed(() => Math.min(1, stats.today.total / goal.value))
const remaining = computed(() => Math.max(0, goal.value - stats.today.total))
const unfinished = computed(() => !!practice.session || memory.active)

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const dateText = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())

const compared = computed(() => {
  const now = stats.yesterday.total
  const before = stats.beforeYesterday.total
  if (!now && !before) return '昨天没有练习'
  if (!before) return '前天没有练习'
  if (now === before) return '与前天持平'
  return now > before ? `比前天多 ${now - before} 题` : `比前天少 ${before - now} 题`
})

const totalQuestions = computed(() => bank.banks.reduce((sum, item) => sum + item.questionCount, 0))
</script>

<template>
  <div class="flex flex-col gap-5" data-testid="home-dashboard">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-title font-semibold">{{ greeting }}，欢迎回来</h1>
        <p class="text-body-sm text-[var(--ink-muted)]">{{ dateText }}</p>
      </div>
      <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="home-go-practice" @click="router.push('/practice')">
        {{ unfinished ? '继续上次练习' : '去练习' }}
      </GBtn>
    </header>

    <!-- 三张主卡：今天的目标 / 昨天的战况 / 明天的任务 -->
    <div class="grid gap-4 lg:grid-cols-3">
      <GCard class="flex flex-col gap-4 p-5" data-testid="today-goal">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-body font-semibold">今天的目标</h2>
          <span v-if="stats.streak > 0" class="chip chip-accent">连续 {{ stats.streak }} 天</span>
        </div>
        <div class="flex items-end gap-2">
          <span class="font-display text-4xl leading-none" data-testid="today-count">{{ stats.today.total }}</span>
          <span class="text-body-sm text-[var(--ink-muted)]">/ {{ goal }} 题</span>
        </div>
        <div class="h-2.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]">
          <div class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500" :style="{ width: `${progress * 100}%` }" />
        </div>
        <p class="text-body-sm text-[var(--ink-muted)]">
          <template v-if="remaining > 0">还差 {{ remaining }} 题</template>
          <template v-else>今日目标已达成</template>
          <template v-if="stats.today.total"> · 正确率 {{ percent(stats.today.correct, stats.today.total) }}</template>
        </p>
      </GCard>

      <GCard class="flex flex-col gap-4 p-5" data-testid="yesterday">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-body font-semibold">昨天的战况</h2>
          <span class="chip">正确率 {{ percent(stats.yesterday.correct, stats.yesterday.total) }}</span>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3 text-center">
            <div class="font-display text-2xl leading-none" data-testid="yesterday-count">{{ stats.yesterday.total }}</div>
            <div class="mt-1 text-caption text-[var(--ink-muted)]">练习</div>
          </div>
          <div class="rounded-2xl bg-[var(--ok-soft)] p-3 text-center text-[var(--ok)]">
            <div class="font-display text-2xl leading-none">{{ stats.yesterday.correct }}</div>
            <div class="mt-1 text-caption">答对</div>
          </div>
          <div class="rounded-2xl bg-[var(--bad-soft)] p-3 text-center text-[var(--bad)]">
            <div class="font-display text-2xl leading-none">{{ stats.yesterday.wrong }}</div>
            <div class="mt-1 text-caption">答错</div>
          </div>
        </div>
        <p class="text-body-sm text-[var(--ink-muted)]">{{ compared }}</p>
      </GCard>

      <GCard class="flex flex-col gap-4 p-5" data-testid="tomorrow">
        <h2 class="text-body font-semibold">明天的任务</h2>
        <ul class="flex flex-col gap-2.5 text-body-sm">
          <li class="flex items-baseline justify-between gap-3">
            <span class="text-[var(--ink-muted)]">复习错题</span>
            <span class="font-semibold"><b class="font-display text-lg" data-testid="tomorrow-review">{{ wrongbook.dueTomorrowCount }}</b> 题</span>
          </li>
          <li class="flex items-baseline justify-between gap-3">
            <span class="text-[var(--ink-muted)]">新练</span>
            <span class="font-semibold"><b class="font-display text-lg">{{ goal }}</b> 题</span>
          </li>
          <li class="flex items-baseline justify-between gap-3">
            <span class="text-[var(--ink-muted)]">记忆卡复习</span>
            <span class="font-semibold"><b class="font-display text-lg" data-testid="tomorrow-memory">{{ memory.dueTomorrowCount }}</b> 题</span>
          </li>
          <li class="flex items-baseline justify-between gap-3">
            <span class="text-[var(--ink-muted)]">收藏夹待练</span>
            <span class="font-semibold"><b class="font-display text-lg">{{ favorites }}</b> 题</span>
          </li>
        </ul>
      </GCard>
    </div>

    <!-- 概览 -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <GCard class="p-4" data-testid="overview-total">
        <div class="text-caption text-[var(--ink-muted)]">累计练习</div>
        <div class="font-display mt-1 text-2xl leading-none" data-testid="total-count">{{ stats.totalCount }}</div>
        <div class="mt-1 text-caption text-[var(--ink-faint)]">正确率 {{ percent(stats.totalCorrect, stats.totalCount) }}</div>
      </GCard>
      <GCard class="p-4" data-testid="overview-wrong">
        <div class="text-caption text-[var(--ink-muted)]">错题本</div>
        <div class="font-display mt-1 text-2xl leading-none">{{ wrongbook.entries.length }}</div>
        <div class="mt-1 text-caption text-[var(--ink-faint)]">待复习 {{ wrongbook.dueCount }} 题</div>
      </GCard>
      <GCard class="p-4" data-testid="overview-banks">
        <div class="text-caption text-[var(--ink-muted)]">题库</div>
        <div class="font-display mt-1 text-2xl leading-none">{{ bank.banks.length }}</div>
        <div class="mt-1 text-caption text-[var(--ink-faint)]">共 {{ totalQuestions }} 题</div>
      </GCard>
      <GCard class="p-4" data-testid="overview-favorite">
        <div class="text-caption text-[var(--ink-muted)]">收藏</div>
        <div class="font-display mt-1 text-2xl leading-none">{{ favorites }}</div>
        <div class="mt-1 text-caption text-[var(--ink-faint)]">记忆卡待复习 {{ memory.dueCount }}</div>
      </GCard>
    </div>

    <GCard class="p-5" data-testid="home-trend">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="text-body font-semibold">最近 14 天正确率</h2>
        <button type="button" class="text-caption font-semibold text-[var(--accent)]" @click="router.push('/stats')">查看统计</button>
      </div>
      <TrendChart :points="stats.trend" />
    </GCard>
  </div>
</template>
