<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { StagedState } from '@/stores/bank'
import type { Bank } from '@/types/models'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'
import GSwitch from '@/components/glass/bridge/GSwitch.vue'

const props = defineProps<{ staged: StagedState | null; banks: Bank[]; busy: boolean }>()
const emit = defineEmits<{ cancel: []; confirm: [overwrite: boolean]; retarget: [bankId: string | null] }>()

const overwrite = ref(false)
const showDetails = ref(false)

watch(
  () => props.staged?.fileName,
  () => {
    overwrite.value = false
    showDetails.value = false
  },
)

const conflicts = computed(() => props.staged?.items.filter((item) => item.status === 'conflict') ?? [])
const duplicates = computed(() => props.staged?.items.filter((item) => item.status === 'duplicate') ?? [])
const errors = computed(() => props.staged?.errors ?? [])
const target = computed(() => props.staged?.targetBankId ?? '')
const targetOptions = computed(() => [
  { value: '', label: `新建题库${props.staged?.name ? `：${props.staged.name}` : ''}` },
  ...props.banks.map((bank) => ({ value: bank.id, label: `已有题库：${bank.name}（${bank.questionCount} 题）` })),
])

function onTargetChange(value: string): void {
  emit('retarget', value === '' ? null : value)
}
</script>

<template>
  <GDialog
    :open="!!staged"
    title="导入确认"
    :description="staged ? `文件：${staged.fileName}` : ''"
    :actions="[
      { label: '取消', variant: 'quiet', onClick: () => emit('cancel') },
      { label: busy ? '正在入库…' : '确认入库', variant: 'solid', onClick: () => emit('confirm', overwrite) },
    ]"
    width-class="w-[min(36rem,calc(100%-2rem))]"
    @update:open="(value) => !value && emit('cancel')"
  >
    <div v-if="staged" class="flex flex-col gap-4">
      <!-- 暂存结果：确认前不会写库 -->
      <div class="grid grid-cols-3 gap-3">
        <div class="rounded-2xl bg-[var(--ok-soft)] p-3 text-center text-[var(--ok)]">
          <div class="text-title font-semibold" data-testid="import-added">{{ staged.added }}</div>
          <div class="text-caption">新增</div>
        </div>
        <div class="rounded-2xl bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] p-3 text-center">
          <div class="text-title font-semibold" data-testid="import-skipped">{{ staged.skipped }}</div>
          <div class="text-caption text-[var(--ink-muted)]">重复跳过</div>
        </div>
        <div class="rounded-2xl bg-[var(--bad-soft)] p-3 text-center text-[var(--bad)]">
          <div class="text-title font-semibold" data-testid="import-conflicts">{{ staged.conflicts }}</div>
          <div class="text-caption">冲突</div>
        </div>
      </div>

      <GSelect :model-value="target" :options="targetOptions" label="导入到" data-testid="import-target" @update:model-value="onTargetChange" />

      <div v-if="conflicts.length" class="flex items-center justify-between gap-3">
        <span class="text-body-sm">用新内容覆盖冲突的 {{ conflicts.length }} 题（默认保留原题）</span>
        <GSwitch v-model="overwrite" data-testid="import-overwrite" />
      </div>

      <p v-if="errors.length" class="text-caption text-[var(--bad)]">有 {{ errors.length }} 条数据无法识别，已忽略。</p>

      <button type="button" class="self-start text-caption font-semibold text-[var(--accent)]" @click="showDetails = !showDetails">
        {{ showDetails ? '收起明细' : '查看明细' }}
      </button>

      <div v-if="showDetails" class="flex max-h-48 flex-col gap-3 overflow-y-auto text-caption">
        <div v-if="conflicts.length">
          <div class="font-semibold text-[var(--bad)]">冲突（id 相同、内容不同）</div>
          <ul class="mt-1 flex flex-col gap-1">
            <li v-for="(item, i) in conflicts.slice(0, 20)" :key="i" class="truncate text-[var(--ink-muted)]">{{ item.reason }}</li>
          </ul>
        </div>
        <div v-if="duplicates.length">
          <div class="font-semibold">重复跳过</div>
          <ul class="mt-1 flex flex-col gap-1">
            <li v-for="(item, i) in duplicates.slice(0, 20)" :key="i" class="truncate text-[var(--ink-muted)]">{{ item.reason }}</li>
          </ul>
        </div>
        <div v-if="errors.length">
          <div class="font-semibold text-[var(--bad)]">无法识别的数据</div>
          <ul class="mt-1 flex flex-col gap-1">
            <li v-for="(error, i) in errors.slice(0, 20)" :key="i" class="text-[var(--ink-muted)]">{{ error }}</li>
          </ul>
        </div>
      </div>
    </div>
  </GDialog>
</template>
