<script setup lang="ts">
/** 题库编辑器：改题库信息 + 题目增删改查（搜索、按题型筛选、分页、批量删除）。 */
import { computed, onActivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBankStore } from '@/stores/bank'
import { useWrongbookStore } from '@/stores/wrongbook'
import type { QuestionRow } from '@/repositories/types'
import type { Question, QuestionType } from '@/types/models'
import { formatAnswer } from '@/utils/aiPrompt'
import { plainSummary, TYPE_TEXT } from '@/utils/format'
import { notify } from '@/utils/notify'
import QuestionEditor from '@/components/QuestionEditor.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GMenu from '@/components/glass/bridge/GMenu.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'
import type { MenuItem } from '@/components/glass/bridge/menuTree'

const PAGE = 20
const MORE_ICON = 'M6 12h.01M12 12h.01M18 12h.01'

const route = useRoute()
const router = useRouter()
const bank = useBankStore()
const wrongbook = useWrongbookStore()

const bankId = computed(() => String(route.params.id ?? ''))
const current = computed(() => bank.banks.find((item) => item.id === bankId.value) ?? null)

const rows = ref<QuestionRow[]>([])
const keyword = ref('')
const typeFilter = ref('all')
const page = ref(1)
const selected = ref<string[]>([])

const name = ref('')
const subject = ref('')
const description = ref('')

const typeOptions = [
  { value: 'all', label: '全部题型' },
  ...(['single', 'multiple', 'judge', 'fill', 'qa'] as QuestionType[]).map((type) => ({ value: type, label: TYPE_TEXT[type] })),
]

async function reload(): Promise<void> {
  if (!bankId.value) return
  rows.value = await bank.listBankQuestions(bankId.value)
  const info = current.value
  if (info) {
    name.value = info.name
    subject.value = info.subject ?? ''
    description.value = info.description ?? ''
  }
  selected.value = selected.value.filter((id) => rows.value.some((row) => row.id === id))
}

onActivated(async () => {
  if (!bank.ready) await bank.load()
  await reload()
})

watch(bankId, () => {
  page.value = 1
  selected.value = []
  void reload()
})
watch([keyword, typeFilter], () => (page.value = 1))

const infoDirty = computed(() => {
  const info = current.value
  if (!info) return false
  return name.value !== info.name || subject.value !== (info.subject ?? '') || description.value !== (info.description ?? '')
})

const filtered = computed(() => {
  const word = keyword.value.trim().toLowerCase()
  return rows.value.filter((row) => {
    if (typeFilter.value !== 'all' && row.type !== typeFilter.value) return false
    if (!word) return true
    return row.stem.toLowerCase().includes(word) || (row.knowledge ?? []).some((tag) => tag.toLowerCase().includes(word))
  })
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE)))
const paged = computed(() => filtered.value.slice((page.value - 1) * PAGE, page.value * PAGE))
const allSelected = computed(() => paged.value.length > 0 && paged.value.every((row) => selected.value.includes(row.id)))

function toggleSelect(id: string): void {
  selected.value = selected.value.includes(id) ? selected.value.filter((item) => item !== id) : [...selected.value, id]
}

function toggleAll(): void {
  const ids = paged.value.map((row) => row.id)
  selected.value = allSelected.value ? selected.value.filter((id) => !ids.includes(id)) : [...new Set([...selected.value, ...ids])]
}

async function saveInfo(): Promise<void> {
  await bank.updateBankInfo(bankId.value, { name: name.value, subject: subject.value, description: description.value })
  notify('题库信息已保存', 'success')
}

const editorOpen = ref(false)
const editing = ref<Question | null>(null)
const editorError = ref('')

function add(): void {
  editing.value = null
  editorError.value = ''
  editorOpen.value = true
}

function edit(row: QuestionRow): void {
  editing.value = { ...row }
  editorError.value = ''
  editorOpen.value = true
}

async function save(question: Question): Promise<void> {
  const result = await bank.saveQuestion(bankId.value, question)
  if (result === 'duplicate') {
    editorError.value = '题库里已经有内容相同的题目'
    return
  }
  editorOpen.value = false
  await Promise.all([reload(), wrongbook.load()])
  notify('已保存', 'success')
}

async function duplicate(row: QuestionRow): Promise<void> {
  await bank.duplicateQuestion(bankId.value, row.id)
  await reload()
  notify('已复制', 'success')
}

const removing = ref<string[]>([])

async function confirmRemove(): Promise<void> {
  const ids = removing.value
  removing.value = []
  if (!ids.length) return
  await bank.deleteQuestions(bankId.value, ids)
  await Promise.all([reload(), wrongbook.load()])
  notify(`已删除 ${ids.length} 题`, 'info')
}

const actions: MenuItem[] = [
  { key: 'edit', label: '编辑' },
  { key: 'duplicate', label: '复制' },
  { key: 'remove', label: '删除', destructive: true, separator: true },
]

function onAction(row: QuestionRow, key: string): void {
  if (key === 'edit') edit(row)
  else if (key === 'duplicate') void duplicate(row)
  else if (key === 'remove') removing.value = [row.id]
}
</script>

<template>
  <div class="flex flex-col gap-5" data-testid="bank-editor">
    <header class="flex flex-wrap items-center gap-3">
      <GBtn size="sm" data-testid="editor-back" @click="router.push('/banks')">返回</GBtn>
      <h1 class="text-title font-semibold">编辑题库</h1>
    </header>

    <GCard v-if="!current" class="flex flex-col items-center gap-4 p-8 text-center">
      <p class="text-body-sm text-[var(--ink-muted)]">这个题库不存在或已被删除。</p>
      <GBtn material="tinted" class="bg-[var(--accent)] text-white" @click="router.push('/banks')">返回题库</GBtn>
    </GCard>

    <template v-else>
      <GCard class="flex flex-col gap-4 p-5 sm:p-6">
        <h2 class="text-body font-semibold">题库信息</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="flex flex-col gap-1.5">
            <span class="g-label">名称</span>
            <input v-model="name" class="g-field" maxlength="60" data-testid="bank-name" />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="g-label">学科</span>
            <input v-model="subject" class="g-field" data-testid="bank-subject" />
          </label>
        </div>
        <label class="flex flex-col gap-1.5">
          <span class="g-label">简介</span>
          <textarea v-model="description" class="g-field min-h-16 resize-y" data-testid="bank-description" />
        </label>
        <div class="flex justify-end">
          <GBtn material="tinted" class="bg-[var(--accent)] text-white" :disabled="!infoDirty" data-testid="bank-info-save" @click="saveInfo">保存信息</GBtn>
        </div>
      </GCard>

      <GCard class="flex flex-col gap-4 p-5 sm:p-6">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-body font-semibold">题目（{{ filtered.length }}）</h2>
          <div class="flex-1" />
          <input v-model="keyword" class="g-field sm:w-56" placeholder="搜索题干或知识点" data-testid="bank-search" />
          <GSelect v-model="typeFilter" :options="typeOptions" data-testid="bank-type-filter" />
          <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="add-question" @click="add">新增题目</GBtn>
        </div>

        <div v-if="selected.length" class="flex flex-wrap items-center gap-3">
          <span class="text-body-sm">已选 {{ selected.length }} 题</span>
          <GBtn size="sm" data-testid="remove-selected" @click="removing = [...selected]">删除所选</GBtn>
          <GBtn size="sm" @click="selected = []">取消选择</GBtn>
        </div>

        <div v-if="!paged.length" class="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-body-sm text-[var(--ink-muted)]">
          没有题目
        </div>

        <template v-else>
          <label class="flex items-center gap-2 text-caption text-[var(--ink-muted)]">
            <input type="checkbox" class="size-4 accent-[var(--accent)]" :checked="allSelected" @change="toggleAll" />
            本页全选
          </label>

          <div
            v-for="(row, i) in paged"
            :key="row.id"
            class="flex items-start gap-3 rounded-2xl border border-[var(--line)] p-3"
            :data-testid="`question-${row.id}`"
          >
            <input type="checkbox" class="mt-1 size-4 shrink-0 accent-[var(--accent)]" :checked="selected.includes(row.id)" @change="toggleSelect(row.id)" />
            <span class="w-8 shrink-0 pt-0.5 text-caption text-[var(--ink-faint)]">{{ (page - 1) * PAGE + i + 1 }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="chip chip-accent">{{ TYPE_TEXT[row.type] }}</span>
                <span v-for="tag in row.knowledge ?? []" :key="tag" class="chip">{{ tag }}</span>
              </div>
              <div class="mt-1 line-clamp-2 text-body-sm">{{ plainSummary(row) }}</div>
              <div class="mt-1 truncate text-caption text-[var(--ink-muted)]">答案：{{ formatAnswer(row) }}</div>
            </div>
            <GMenu :items="actions" :icon="MORE_ICON" :aria-label="`第 ${(page - 1) * PAGE + i + 1} 题的操作`" :data-testid="`question-menu-${row.id}`" @select="(key) => onAction(row, key)" />
          </div>

          <div v-if="pageCount > 1" class="flex items-center justify-center gap-3">
            <GBtn size="sm" :disabled="page <= 1" @click="page--">上一页</GBtn>
            <span class="text-body-sm text-[var(--ink-muted)]">{{ page }} / {{ pageCount }}</span>
            <GBtn size="sm" :disabled="page >= pageCount" @click="page++">下一页</GBtn>
          </div>
        </template>
      </GCard>

      <QuestionEditor v-model:open="editorOpen" :question="editing" :error="editorError" @save="save" />

      <GDialog
        :open="removing.length > 0"
        title="删除题目"
        :description="`选中的 ${removing.length} 道题会连同错题记录与记忆卡一起删除。`"
        :actions="[
          { label: '取消', variant: 'quiet' },
          { label: '删除', variant: 'destructive', onClick: confirmRemove },
        ]"
        @update:open="(value) => !value && (removing = [])"
      />
    </template>
  </div>
</template>
