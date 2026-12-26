<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useBankStore } from '@/stores/bank'
import { useMemoryStore } from '@/stores/memory'
import { usePracticeStore } from '@/stores/practice'
import { useSettingsStore } from '@/stores/settings'
import type { PracticeConfig, Question } from '@/types/models'
import { buildAiPrompt } from '@/utils/aiPrompt'
import { formatDuration } from '@/utils/format'
import { notify } from '@/utils/notify'
import AiPromptDialog from '@/components/AiPromptDialog.vue'
import ExplainPanel from '@/components/ExplainPanel.vue'
import MemorySession from '@/components/MemorySession.vue'
import NoteDialog from '@/components/NoteDialog.vue'
import PracticeSetup from '@/components/PracticeSetup.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import QuestionDrawer from '@/components/QuestionDrawer.vue'
import StarRating from '@/components/StarRating.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'

const router = useRouter()
const practice = usePracticeStore()
const memory = useMemoryStore()
const bank = useBankStore()
const settings = useSettingsStore()

const card = ref<InstanceType<typeof QuestionCard> | null>(null)
const drawerOpen = ref(false)
const aiOpen = ref(false)
const noteOpen = ref(false)
const touch = { x: 0, y: 0 }

const config = ref<PracticeConfig>({
  mode: 'sequential',
  bankId: bank.activeBankId,
  count: settings.settings.defaultCount,
  shuffleOptions: settings.settings.defaultShuffleOptions,
  timed: settings.settings.defaultTimed,
  showExplanation: settings.settings.defaultShowExplanation,
  memoryScope: 'plan',
})
const poolCount = ref(0)
const busy = ref(false)

const session = computed(() => practice.session)
const item = computed(() => practice.current)
const answer = computed(() => practice.currentAnswer)
const flagged = computed(() => !!item.value && practice.flags.includes(item.value.key))
const isLast = computed(() => practice.index >= practice.items.length - 1)
const elapsed = computed(() => {
  const active = session.value
  if (!active) return 0
  return (active.finishedAt ?? Date.now()) - active.startedAt
})

const resolveAsset = (path: string): string | undefined => bank.assetUrl(path, item.value?.bankId)

const prompt = computed(() => {
  if (!item.value) return ''
  const subject = bank.banks.find((entry) => entry.id === item.value?.bankId)?.subject || settings.settings.aiSubject
  return buildAiPrompt({ question: item.value.question, userAnswer: answer.value?.userAnswer ?? '', subject })
})

watch(
  () => item.value?.bankId,
  (bankId) => {
    if (bankId) void bank.ensureAssets(bankId)
  },
  { immediate: true },
)

async function refreshPool(): Promise<void> {
  try {
    poolCount.value = config.value.mode === 'memory' ? await memory.countPool(config.value) : await practice.countPool(config.value)
  } catch {
    poolCount.value = 0
  }
}

watch(config, refreshPool, { deep: true })

// 页面被缓存：每次回到练习页都重新接上快捷键、刷新可练题量
onActivated(async () => {
  window.addEventListener('keydown', onKeydown)
  if (!bank.ready) await bank.load()
  config.value = { ...config.value, bankId: config.value.bankId && bank.enabledBanks.some((entry) => entry.id === config.value.bankId) ? config.value.bankId : bank.activeBankId }
  await refreshPool()
})

onDeactivated(() => window.removeEventListener('keydown', onKeydown))

async function startPractice(): Promise<void> {
  busy.value = true
  try {
    const ok = config.value.mode === 'memory' ? await memory.start(config.value) : await practice.start(config.value)
    if (!ok) notify('当前配置下没有可练的题', 'info')
  } finally {
    busy.value = false
  }
}

async function submit(userAnswer: string, correct?: boolean): Promise<void> {
  await practice.submit(userAnswer, correct)
}

async function patchQuestion(patch: Partial<Question>): Promise<void> {
  const current = item.value
  if (!current) return
  await bank.updateQuestion(current.bankId, current.question.id, patch)
  practice.patchItem(current.key, patch)
}

function toggleFavorite(): void {
  void patchQuestion({ favorite: !item.value?.question.favorite })
}

function saveNote(note: string): void {
  noteOpen.value = false
  void patchQuestion({ note })
  notify('笔记已保存', 'success')
}

function goNext(): void {
  if (isLast.value) void practice.finish()
  else practice.next()
}

async function restart(): Promise<void> {
  const previous = session.value?.config
  practice.reset()
  if (previous) await practice.start(previous)
}

/** 桌面快捷键：数字 1-4 直选，Enter 下一题，← → 切题。 */
function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
  if (memory.active || drawerOpen.value || aiOpen.value || noteOpen.value || !session.value || practice.finished) return
  if (event.key >= '1' && event.key <= '9') {
    card.value?.pickByIndex(Number(event.key) - 1)
    event.preventDefault()
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    goNext()
    return
  }
  if (event.key === 'ArrowRight') practice.next()
  else if (event.key === 'ArrowLeft') practice.prev()
}

/** 移动端左右滑动切题。 */
function onTouchStart(event: TouchEvent): void {
  touch.x = event.changedTouches[0]?.clientX ?? 0
  touch.y = event.changedTouches[0]?.clientY ?? 0
}

function onTouchEnd(event: TouchEvent): void {
  const dx = (event.changedTouches[0]?.clientX ?? 0) - touch.x
  const dy = (event.changedTouches[0]?.clientY ?? 0) - touch.y
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  if (dx < 0) practice.next()
  else practice.prev()
}
</script>

<template>
  <!-- 记忆模式（背单词式的间隔重复） -->
  <MemorySession v-if="memory.active" />

  <!-- 没有进行中的练习：练习设置就在这一页 -->
  <div v-else-if="!session" class="flex flex-col gap-4" data-testid="practice-empty">
    <header>
      <h1 class="text-title font-semibold">练习</h1>
    </header>

    <GCard v-if="!bank.banks.length" class="flex flex-col items-center gap-4 p-8 text-center">
      <h2 class="text-body font-semibold">还没有题库</h2>
      <p class="text-body-sm text-[var(--ink-muted)]">先到「题库」页导入 zip / json / md / csv。</p>
      <GBtn material="tinted" class="bg-[var(--accent)] text-white" @click="router.push('/banks')">去题库页</GBtn>
    </GCard>

    <GCard v-else class="p-5 sm:p-6" data-testid="setup-card">
      <h2 class="mb-4 text-body font-semibold">开始练习</h2>
      <PracticeSetup v-model:config="config" :banks="bank.enabledBanks" :pool-count="poolCount" :memory-plan="memory.plan" :busy="busy" @start="startPractice" />
    </GCard>
  </div>

  <div v-else-if="practice.finished" class="flex flex-col gap-4">
    <GCard class="flex flex-col items-center gap-5 p-6 text-center sm:p-8" data-testid="summary">
      <h1 class="text-title font-semibold">练习完成</h1>
      <div class="grid w-full max-w-md grid-cols-3 gap-3">
        <div class="rounded-2xl bg-[var(--ok-soft)] p-3 text-[var(--ok)]">
          <div class="text-title font-semibold" data-testid="summary-correct">{{ practice.correctCount }} / {{ practice.items.length }}</div>
          <div class="text-caption">答对</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-title font-semibold" data-testid="summary-accuracy">
            {{ practice.items.length ? Math.round((practice.correctCount / practice.items.length) * 100) : 0 }}%
          </div>
          <div class="text-caption text-[var(--ink-muted)]">正确率</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-title font-semibold">{{ formatDuration(elapsed) }}</div>
          <div class="text-caption text-[var(--ink-muted)]">用时</div>
        </div>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        <GBtn @click="router.push('/home')">回首页</GBtn>
        <GBtn @click="practice.reset()">换一种模式</GBtn>
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" @click="restart">再练一轮</GBtn>
      </div>
    </GCard>
  </div>

  <div v-else class="flex flex-col gap-4" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
    <GCard class="flex items-center gap-3 px-4 py-3" data-testid="practice-topbar">
      <GBtn size="sm" :disabled="practice.index === 0" data-testid="prev-question" @click="practice.prev()">上一题</GBtn>
      <div class="min-w-0 flex-1">
        <div class="flex items-center justify-between text-caption text-[var(--ink-muted)]">
          <span data-testid="progress-text">{{ practice.index + 1 }} / {{ practice.items.length }}</span>
          <span v-if="session.config.timed > 0" data-testid="timer">剩余 {{ practice.timeLeft }} 秒</span>
        </div>
        <div class="mt-1 h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]">
          <div class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300" :style="{ width: `${practice.progress * 100}%` }" />
        </div>
      </div>
      <GBtn size="sm" data-testid="open-drawer" @click="drawerOpen = true">题号</GBtn>
    </GCard>

    <QuestionCard v-if="item" ref="card" :item="item" :answer="answer" :resolve-asset="resolveAsset" @submit="submit" />

    <ExplainPanel
      v-if="item"
      :question="item.question"
      :answer="answer"
      :show-explanation="session.config.showExplanation"
      :resolve-asset="resolveAsset"
      @ask-ai="aiOpen = true"
    />

    <GCard class="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="action-bar">
      <div class="flex flex-wrap items-center gap-2">
        <GBtn
          size="sm"
          :material="item?.question.favorite ? 'tinted' : 'clear'"
          :class="item?.question.favorite ? 'bg-amber-400 text-white' : ''"
          data-testid="toggle-favorite"
          @click="toggleFavorite"
        >
          {{ item?.question.favorite ? '已收藏' : '收藏' }}
        </GBtn>
        <StarRating :model-value="item?.question.stars ?? 0" @update:model-value="(stars) => patchQuestion({ stars: stars as Question['stars'] })" />
        <GBtn size="sm" data-testid="open-note" @click="noteOpen = true">笔记</GBtn>
        <GBtn size="sm" data-testid="quit-practice" @click="practice.reset()">退出练习</GBtn>
        <GBtn
          size="sm"
          :material="flagged ? 'tinted' : 'clear'"
          :class="flagged ? 'bg-[var(--warn)] text-white' : ''"
          data-testid="toggle-flag"
          @click="item && practice.toggleFlag(item.key)"
        >
          {{ flagged ? '已标记' : '疑难点' }}
        </GBtn>
      </div>
      <div class="flex items-center gap-2">
        <GBtn :disabled="practice.index === 0" data-testid="prev-question-bar" @click="practice.prev()">上一题</GBtn>
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="next-question" @click="goNext">
          {{ isLast ? '完成练习' : '下一题' }}
        </GBtn>
      </div>
    </GCard>

    <QuestionDrawer
      v-model:open="drawerOpen"
      :items="practice.items"
      :answers="practice.answers"
      :index="practice.index"
      :flags="practice.flags"
      @jump="(target) => { practice.goTo(target); drawerOpen = false }"
      @toggle-flag="practice.toggleFlag"
    />

    <AiPromptDialog v-model:open="aiOpen" :prompt="prompt" />
    <NoteDialog v-model:open="noteOpen" :note="item?.question.note ?? ''" @save="saveNote" />
  </div>
</template>
