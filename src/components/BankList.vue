<script setup lang="ts">
import { ref } from 'vue'
import type { Bank } from '@/types/models'
import { formatRelative } from '@/utils/format'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GMenu from '@/components/glass/bridge/GMenu.vue'
import GSwitch from '@/components/glass/bridge/GSwitch.vue'
import type { MenuItem } from '@/components/glass/bridge/menuTree'

defineProps<{ banks: Bank[]; activeBankId: string | null }>()
const emit = defineEmits<{
  select: [id: string]
  edit: [id: string]
  toggle: [id: string, enabled: boolean]
  remove: [id: string]
  exportBank: [id: string]
}>()

const removing = ref<Bank | null>(null)

const MORE_ICON = 'M6 12h.01M12 12h.01M18 12h.01'

const actions: MenuItem[] = [
  { key: 'edit', label: '编辑题库' },
  { key: 'export', label: '导出' },
  { key: 'remove', label: '删除', destructive: true, separator: true },
]

function onAction(bank: Bank, key: string): void {
  if (key === 'edit') emit('edit', bank.id)
  else if (key === 'export') emit('exportBank', bank.id)
  else if (key === 'remove') removing.value = bank
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="!banks.length" class="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-body-sm text-[var(--ink-muted)]">
      还没有题库
    </div>

    <div
      v-for="bank in banks"
      :key="bank.id"
      class="flex flex-col gap-3 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center"
      :class="bank.id === activeBankId ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_7%,transparent)]' : 'border-[var(--line)]'"
      :data-testid="`bank-${bank.id}`"
    >
      <button type="button" class="min-w-0 flex-1 text-left" @click="emit('select', bank.id)">
        <div class="flex items-center gap-2">
          <span class="truncate text-body font-semibold">{{ bank.name }}</span>
          <span v-if="bank.id === activeBankId" class="chip chip-accent">当前</span>
          <span v-if="!bank.enabled" class="chip">已停用</span>
        </div>
        <div class="mt-1 truncate text-caption text-[var(--ink-muted)]">
          {{ bank.questionCount }} 题<template v-if="bank.subject"> · {{ bank.subject }}</template> · 更新于 {{ formatRelative(bank.updatedAt) }}
        </div>
      </button>

      <div class="flex items-center gap-3 self-end sm:self-auto">
        <GSwitch :model-value="bank.enabled" :data-testid="`bank-toggle-${bank.id}`" @update:model-value="(value) => emit('toggle', bank.id, value)" />
        <!-- 行操作收进动作菜单：从按钮里涌出来 -->
        <GMenu :items="actions" :icon="MORE_ICON" :aria-label="`「${bank.name}」的操作`" :data-testid="`bank-menu-${bank.id}`" @select="(key) => onAction(bank, key)" />
      </div>
    </div>

    <GDialog
      :open="!!removing"
      title="删除题库"
      :description="removing ? `「${removing.name}」的 ${removing.questionCount} 道题、错题与练习记录会一并删除。` : ''"
      :actions="[
        { label: '取消', variant: 'quiet' },
        { label: '删除', variant: 'destructive', onClick: () => removing && emit('remove', removing.id) },
      ]"
      @update:open="(value) => !value && (removing = null)"
    >
      <p class="text-body-sm text-[var(--ink-muted)]">删除后无法恢复，建议先导出备份。</p>
    </GDialog>
  </div>
</template>
