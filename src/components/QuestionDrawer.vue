<script setup lang="ts">
import { computed } from 'vue'
import type { AnswerState, SessionItem } from '@/stores/practice'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'

const props = defineProps<{
  open: boolean
  items: SessionItem[]
  answers: Record<string, AnswerState>
  index: number
  flags: string[]
}>()

const emit = defineEmits<{ 'update:open': [open: boolean]; jump: [index: number]; toggleFlag: [key: string] }>()

const answered = computed(() => Object.keys(props.answers).length)
const currentKey = computed(() => props.items[props.index]?.key ?? '')
const currentFlagged = computed(() => props.flags.includes(currentKey.value))

function stateOf(key: string): string {
  const answer = props.answers[key]
  if (!answer) return 'idle'
  return answer.correct ? 'ok' : 'bad'
}

const stateClass: Record<string, string> = {
  idle: 'border-[var(--line)] text-[var(--ink-muted)]',
  ok: 'border-transparent bg-[var(--ok-soft)] text-[var(--ok)]',
  bad: 'border-transparent bg-[var(--bad-soft)] text-[var(--bad)]',
}
</script>

<template>
  <GDialog
    :open="open"
    title="题号导航"
    :description="`已作答 ${answered} / ${items.length}`"
    :actions="[{ label: '关闭', variant: 'quiet' }]"
    width-class="w-[min(34rem,calc(100%-2rem))]"
    @update:open="(value) => emit('update:open', value)"
  >
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-6 gap-2 sm:grid-cols-8" data-testid="drawer-grid">
        <button
          v-for="(item, i) in items"
          :key="item.key"
          type="button"
          class="relative flex h-10 items-center justify-center rounded-xl border text-ui font-semibold transition-colors"
          :class="[stateClass[stateOf(item.key)], i === index ? 'ring-2 ring-[var(--accent)]' : '']"
          :data-testid="`drawer-${i}`"
          :data-state="stateOf(item.key)"
          @click="emit('jump', i)"
        >
          {{ i + 1 }}
          <span v-if="flags.includes(item.key)" class="absolute top-1 right-1 size-2 rounded-full bg-[var(--warn)]" />
        </button>
      </div>

      <div class="flex items-center justify-between gap-3">
        <span class="text-caption text-[var(--ink-muted)]">当前第 {{ index + 1 }} 题</span>
        <GBtn size="sm" data-testid="drawer-flag" @click="emit('toggleFlag', currentKey)">
          {{ currentFlagged ? '取消疑难点标记' : '标记为疑难点' }}
        </GBtn>
      </div>

      <div class="flex flex-wrap gap-4 text-caption text-[var(--ink-muted)]">
        <span class="flex items-center gap-1.5"><i class="size-3 rounded bg-[var(--ok-soft)]" />答对</span>
        <span class="flex items-center gap-1.5"><i class="size-3 rounded bg-[var(--bad-soft)]" />答错</span>
        <span class="flex items-center gap-1.5"><i class="size-3 rounded border border-[var(--line)]" />未答</span>
        <span class="flex items-center gap-1.5"><i class="size-2 rounded-full bg-[var(--warn)]" />疑难点</span>
      </div>
    </div>
  </GDialog>
</template>
