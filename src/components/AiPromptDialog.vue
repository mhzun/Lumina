<script setup lang="ts">
import { copyText, shareText } from '@/utils/platform'
import { notify } from '@/utils/notify'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'

const props = defineProps<{ open: boolean; prompt: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const canShare = typeof navigator !== 'undefined' && typeof (navigator as Navigator & { share?: unknown }).share === 'function'

async function copy(): Promise<void> {
  const ok = await copyText(props.prompt)
  notify(ok ? '已复制提示词' : '复制失败，请手动选中复制', ok ? 'success' : 'error')
}

async function share(): Promise<void> {
  const ok = await shareText(props.prompt)
  if (!ok) await copy()
}
</script>

<template>
  <GDialog
    :open="open"
    title="问 AI 要解析"
    description="把下面的提示词复制到任意 AI 对话里。"
    :actions="[{ label: '关闭', variant: 'quiet' }]"
    width-class="w-[min(36rem,calc(100%-2rem))]"
    @update:open="(value) => emit('update:open', value)"
  >
    <!-- 全软件只有这段提示词可以选中复制 -->
    <textarea class="g-field h-64 resize-none font-mono text-xs" readonly :value="prompt" data-selectable data-testid="ai-prompt-text" />
    <div class="mt-3 flex flex-wrap gap-3">
      <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="ai-copy" @click="copy">复制提示词</GBtn>
      <GBtn v-if="canShare" data-testid="ai-share" @click="share">分享</GBtn>
    </div>
  </GDialog>
</template>
