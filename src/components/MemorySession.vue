<script setup lang="ts">
/** 记忆模式的答题界面：先只看题干回想 → 翻面看答案 → 选「不认识 / 模糊 / 认识」。 */
import { computed, onActivated, onDeactivated, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useBankStore } from '@/stores/bank'
import { useMemoryStore, retentionOf, type MemoryRating } from '@/stores/memory'
import { formatAnswer } from '@/utils/aiPrompt'
import { TYPE_TEXT } from '@/utils/format'
import { renderMarkdown } from '@/utils/markdown'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'

const router = useRouter()
const memory = useMemoryStore()
const bank = useBankStore()

const item = computed(() => memory.current)
const card = computed(() => (item.value ? memory.cards[item.value.key] : undefined))
const retention = computed(() => (card.value ? retentionOf(card.value) : 0))
const stageText = computed(() => (card.value ? (card.value.level > 0 ? `第 ${card.value.level} 轮` : '还没记住') : '新题'))
const resolveAsset = (path: string): string | undefined => bank.assetUrl(path, item.value?.bankId)
const stemHtml = computed(() => (item.value ? renderMarkdown(item.value.question.stem, { resolveAsset }) : ''))
const answerHtml = computed(() => (item.value ? renderMarkdown(formatAnswer(item.value.question), { inline: true }) : ''))
const explanationHtml = computed(() => (item.value?.question.explanation ? renderMarkdown(item.value.question.explanation, { resolveAsset }) : ''))

watch(
  () => item.value?.bankId,
  (bankId) => {
    if (bankId) void bank.ensureAssets(bankId)
  },
  { immediate: true },
)

const KEYS: Record<string, MemoryRating> = { '1': 'again', '2': 'hard', '3': 'good', Enter: 'good', ' ': 'good' }

function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
  if (!memory.active || memory.finished) return
  if (!memory.revealed) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      memory.reveal()
    }
    return
  }
  const rating = KEYS[event.key]
  if (!rating) return
  event.preventDefault()
  void memory.rate(rating)
}

onActivated(() => window.addEventListener('keydown', onKeydown))
onDeactivated(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div v-if="memory.finished" class="flex flex-col gap-4">
    <GCard class="flex flex-col items-center gap-5 p-6 text-center sm:p-8" data-testid="memory-summary">
      <h1 class="text-title font-semibold">记忆复习完成</h1>
      <div class="grid w-full max-w-md grid-cols-3 gap-3">
        <div class="rounded-2xl bg-[var(--ok-soft)] p-3 text-[var(--ok)]">
          <div class="text-title font-semibold" data-testid="memory-good">{{ memory.counts.good }}</div>
          <div class="text-caption">认识</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3">
          <div class="text-title font-semibold" data-testid="memory-hard">{{ memory.counts.hard }}</div>
          <div class="text-caption text-[var(--ink-muted)]">模糊</div>
        </div>
        <div class="rounded-2xl bg-[var(--bad-soft)] p-3 text-[var(--bad)]">
          <div class="text-title font-semibold" data-testid="memory-again">{{ memory.counts.again }}</div>
          <div class="text-caption">不认识</div>
        </div>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        <GBtn @click="router.push('/home')">回首页</GBtn>
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" @click="memory.reset()">再练一组</GBtn>
      </div>
    </GCard>
  </div>

  <div v-else class="flex flex-col gap-4" data-testid="memory-session">
    <GCard class="flex items-center gap-3 px-4 py-3">
      <div class="min-w-0 flex-1">
        <div class="flex items-center justify-between text-caption text-[var(--ink-muted)]">
          <span data-testid="memory-progress">{{ memory.pos + 1 }} / {{ memory.total }}</span>
          <span>认识 {{ memory.counts.good }} · 模糊 {{ memory.counts.hard }} · 不认识 {{ memory.counts.again }}</span>
        </div>
        <div class="mt-1 h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]">
          <div class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300" :style="{ width: `${memory.progress * 100}%` }" />
        </div>
      </div>
      <GBtn size="sm" data-testid="quit-memory" @click="memory.reset()">退出</GBtn>
    </GCard>

    <GCard v-if="item" class="flex flex-col gap-5 p-6" data-testid="memory-card">
      <div class="flex flex-wrap items-center gap-2">
        <span class="chip chip-accent">{{ TYPE_TEXT[item.question.type] }}</span>
        <span class="chip" data-testid="memory-stage">{{ stageText }}</span>
        <span v-if="card" class="chip" data-testid="memory-retention">记忆持久度 {{ retention }}%</span>
        <span v-for="tag in item.question.knowledge ?? []" :key="tag" class="chip">{{ tag }}</span>
      </div>

      <div class="md text-[17px]" data-testid="memory-stem" v-html="stemHtml" />

      <template v-if="memory.revealed">
        <div class="rounded-2xl border border-[var(--line)] p-4" data-testid="memory-answer">
          <div class="text-caption text-[var(--ink-muted)]">答案</div>
          <div class="md mt-1 text-[15px]" v-html="answerHtml" />
        </div>
        <div v-if="explanationHtml" class="md text-[15px]" v-html="explanationHtml" />

        <div class="flex flex-wrap gap-3">
          <GBtn class="flex-1 flex-col gap-0.5" data-testid="memory-rate-again" @click="memory.rate('again')">
            不认识
            <span class="text-caption font-normal opacity-60">{{ memory.nextLabel('again') }}</span>
          </GBtn>
          <GBtn class="flex-1 flex-col gap-0.5" data-testid="memory-rate-hard" @click="memory.rate('hard')">
            模糊
            <span class="text-caption font-normal opacity-60">{{ memory.nextLabel('hard') }}</span>
          </GBtn>
          <GBtn class="flex-1 flex-col gap-0.5" material="tinted" :class="'bg-[var(--accent)] text-white'" data-testid="memory-rate-good" @click="memory.rate('good')">
            认识
            <span class="text-caption font-normal opacity-70">{{ memory.nextLabel('good') }}</span>
          </GBtn>
        </div>
      </template>

      <div v-else class="flex flex-wrap items-center justify-center gap-3">
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="memory-reveal" @click="memory.reveal()">显示答案</GBtn>
        <GBtn data-testid="memory-master" @click="memory.master()">已掌握，斩</GBtn>
      </div>
    </GCard>
  </div>
</template>
