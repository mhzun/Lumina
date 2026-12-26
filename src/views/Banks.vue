<script setup lang="ts">
import { computed, onActivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useBankStore } from '@/stores/bank'
import { useWrongbookStore } from '@/stores/wrongbook'
import { saveFile } from '@/utils/platform'
import { notify } from '@/utils/notify'
import BankList from '@/components/BankList.vue'
import ImportDialog from '@/components/ImportDialog.vue'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'
import GDialog from '@/components/glass/bridge/GDialog.vue'

const router = useRouter()
const bank = useBankStore()
const wrongbook = useWrongbookStore()

const importBusy = ref(false)
const pendingFile = ref<File | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const creating = ref(false)
const newName = ref('')
const newSubject = ref('')
const newDescription = ref('')
const createError = ref('')

function openCreate(): void {
  newName.value = ''
  newSubject.value = ''
  newDescription.value = ''
  createError.value = ''
  creating.value = true
}

async function createBank(): Promise<void> {
  if (!newName.value.trim()) {
    createError.value = '题库名称不能为空'
    return
  }
  const created = await bank.createBank({ name: newName.value, subject: newSubject.value, description: newDescription.value })
  creating.value = false
  notify('题库已创建', 'success')
  await router.push(`/banks/${created.id}/edit`)
}

const latestBatch = computed(() => bank.batches[0] ?? null)
const totalQuestions = computed(() => bank.banks.reduce((sum, item) => sum + item.questionCount, 0))

onActivated(async () => {
  if (!bank.ready) await bank.load()
})

async function stage(file: File, targetBankId: string | null): Promise<void> {
  try {
    await bank.stageFile(file, targetBankId)
    const staged = bank.staged
    if (staged && staged.added + staged.conflicts === 0) notify('没有可导入的新题', 'info')
  } catch (error) {
    notify(`解析失败：${(error as Error).message}`, 'error')
  }
}

function onImportClick(): void {
  fileInput.value?.click()
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  pendingFile.value = file
  await stage(file, bank.activeBankId)
}

async function retarget(bankId: string | null): Promise<void> {
  if (pendingFile.value) await stage(pendingFile.value, bankId)
}

function cancelImport(): void {
  bank.discardStaged()
  pendingFile.value = null
}

async function confirmImport(overwrite: boolean): Promise<void> {
  importBusy.value = true
  try {
    const batch = await bank.commitStaged(overwrite)
    pendingFile.value = null
    if (batch) {
      await wrongbook.load()
      notify(`已入库：新增 ${batch.added} 题，跳过 ${batch.skipped} 题`, 'success')
    }
  } catch (error) {
    notify(`入库失败：${(error as Error).message}`, 'error')
  } finally {
    importBusy.value = false
  }
}

async function undoImport(batchId: string): Promise<void> {
  await bank.undoBatch(batchId)
  await wrongbook.load()
  notify('已撤销这次导入', 'info')
}

async function exportBank(id: string): Promise<void> {
  const target = bank.banks.find((item) => item.id === id)
  const blob = await bank.exportBank(id)
  const ok = await saveFile(`${target?.name ?? '题库'}.zip`, blob)
  if (ok) notify('已导出题库 zip', 'success')
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-title font-semibold">题库</h1>
        <p class="text-body-sm text-[var(--ink-muted)]" data-testid="bank-summary">
          共 {{ bank.banks.length }} 个题库 · {{ totalQuestions }} 题<template v-if="bank.activeBank"> · 当前「{{ bank.activeBank.name }}」</template>
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <GBtn data-testid="create-bank" @click="openCreate">新建题库</GBtn>
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="import-button" @click="onImportClick">导入题库</GBtn>
      </div>
      <input ref="fileInput" type="file" class="hidden" accept=".zip,.json,.md,.markdown,.csv,.txt" data-testid="file-input" @change="onFileChange" />
    </header>

    <GCard class="p-5 sm:p-6" data-testid="bank-card">
      <BankList
        :banks="bank.banks"
        :active-bank-id="bank.activeBankId"
        @select="bank.selectBank"
        @edit="(id) => router.push(`/banks/${id}/edit`)"
        @toggle="(id, enabled) => bank.setBankEnabled(id, enabled)"
        @remove="(id) => bank.deleteBank(id)"
        @export-bank="exportBank"
      />
    </GCard>

    <GCard v-if="latestBatch" class="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="undo-banner">
      <span class="text-body-sm text-[var(--ink-muted)]">
        上次导入「{{ latestBatch.fileName }}」：新增 {{ latestBatch.added }} 题，跳过 {{ latestBatch.skipped }} 题，冲突 {{ latestBatch.conflicts }} 题
      </span>
      <GBtn size="sm" data-testid="undo-import" @click="undoImport(latestBatch.id)">撤销这次导入</GBtn>
    </GCard>

    <ImportDialog
      :staged="bank.staged"
      :banks="bank.banks"
      :busy="importBusy"
      @cancel="cancelImport"
      @confirm="confirmImport"
      @retarget="retarget"
    />

    <GDialog
      :open="creating"
      title="新建题库"
      :actions="[{ label: '取消', variant: 'quiet' }]"
      @update:open="(value) => !value && (creating = false)"
    >
      <div class="flex flex-col gap-3.5">
        <label class="flex flex-col gap-1.5">
          <span class="g-label">名称</span>
          <input v-model="newName" class="g-field" maxlength="60" data-testid="new-bank-name" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="g-label">学科</span>
          <input v-model="newSubject" class="g-field" data-testid="new-bank-subject" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="g-label">简介</span>
          <textarea v-model="newDescription" class="g-field min-h-16 resize-y" data-testid="new-bank-description" />
        </label>
        <p v-if="createError" class="text-body-sm text-[var(--bad)]">{{ createError }}</p>
        <div class="flex justify-end">
          <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="new-bank-create" @click="createBank">创建</GBtn>
        </div>
      </div>
    </GDialog>
  </div>
</template>
