<script setup lang="ts">
import { ref, watch } from 'vue'
import { renderMarkdown } from '@/utils/markdown'
import GDialog from '@/components/glass/bridge/GDialog.vue'

const props = defineProps<{ open: boolean; note: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; save: [note: string] }>()

const draft = ref('')
const preview = ref(false)

watch(
  () => props.open,
  (open) => {
    if (open) {
      draft.value = props.note ?? ''
      preview.value = false
    }
  },
)
</script>

<template>
  <GDialog
    :open="open"
    title="笔记"
    description="支持 Markdown；随题库导入导出一起保留。"
    :actions="[
      { label: '取消', variant: 'quiet' },
      { label: '保存', variant: 'solid', onClick: () => emit('save', draft) },
    ]"
    width-class="w-[min(36rem,calc(100%-2rem))]"
    @update:open="(value) => emit('update:open', value)"
  >
    <div class="flex flex-col gap-3">
      <div class="flex gap-2">
        <button type="button" class="chip" :class="!preview ? 'chip-accent' : ''" @click="preview = false">编辑</button>
        <button type="button" class="chip" :class="preview ? 'chip-accent' : ''" @click="preview = true">预览</button>
      </div>
      <textarea
        v-if="!preview"
        v-model="draft"
        class="g-field h-56 resize-none"
        placeholder="写下你的理解、易错点……"
        data-testid="note-input"
      />
      <div v-else class="md min-h-56 rounded-2xl border border-[var(--line)] p-4 text-[15px]" v-html="renderMarkdown(draft) || '<p>（空）</p>'" />
    </div>
  </GDialog>
</template>
