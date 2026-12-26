import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import JSZip from 'jszip'
import { getRepo } from '@/repositories'
import type { QuestionRow } from '@/repositories/types'
import type { Asset, BackupData, Bank, ImportBatch, Question } from '@/types/models'
import { contentHashOf, uid } from '@/utils/hash'
import { mergeForOverwrite, parseImportFile, stageQuestions, type StagedImport } from '@/utils/importer'

export interface StagedState extends StagedImport {
  /** null = 导入为新题库 */
  targetBankId: string | null
}

function stripRow(row: QuestionRow): Question {
  const { bankId: _bankId, contentHash: _hash, ...question } = row
  void _bankId
  void _hash
  return question
}

export const useBankStore = defineStore('bank', () => {
  const banks = ref<Bank[]>([])
  const activeBankId = ref<string | null>(null)
  const questions = ref<QuestionRow[]>([])
  /** 每个题库的资源地址表：路径 / 归一化路径 / ~文件名 → data URL */
  const assetMaps = ref<Record<string, Record<string, string>>>({})
  const batches = ref<ImportBatch[]>([])
  const staged = ref<StagedState | null>(null)
  const loading = ref(false)
  const ready = ref(false)

  const activeBank = computed(() => banks.value.find((bank) => bank.id === activeBankId.value) ?? null)
  const enabledBanks = computed(() => banks.value.filter((bank) => bank.enabled))

  async function load(): Promise<void> {
    const repo = await getRepo()
    loading.value = true
    try {
      const [list, batchList] = await Promise.all([repo.listBanks(), repo.listBatches()])
      banks.value = list
      batches.value = batchList
      if (!activeBankId.value || !list.some((bank) => bank.id === activeBankId.value)) {
        activeBankId.value = (list.find((bank) => bank.enabled) ?? list[0])?.id ?? null
      }
      if (activeBankId.value) await selectBank(activeBankId.value)
      else questions.value = []
    } finally {
      loading.value = false
      ready.value = true
    }
  }

  async function ensureAssets(bankId: string, force = false): Promise<void> {
    if (!force && assetMaps.value[bankId]) return
    const repo = await getRepo()
    const assets = await repo.listAssets(bankId)
    const urls: Record<string, string> = {}
    for (const asset of assets) {
      const url = `data:${asset.mime};base64,${asset.data}`
      const path = asset.path.replace(/^\.\//, '').replace(/^\/+/, '')
      urls[asset.path] = url
      urls[path] = url
      urls[`~${path.split('/').pop()?.toLowerCase() ?? path}`] = url
    }
    assetMaps.value = { ...assetMaps.value, [bankId]: urls }
  }

  async function selectBank(id: string): Promise<void> {
    const repo = await getRepo()
    activeBankId.value = id
    const [rows] = await Promise.all([repo.listQuestions(id), ensureAssets(id)])
    questions.value = rows
  }

  /** 把题目里的相对图片路径换成可显示的地址（默认当前题库）。 */
  function assetUrl(path: string | undefined, bankId?: string | null): string | undefined {
    if (!path) return undefined
    const urls = assetMaps.value[bankId ?? activeBankId.value ?? '']
    if (!urls) return undefined
    if (urls[path]) return urls[path]
    const clean = path.replace(/^\.\//, '').replace(/^\/+/, '')
    if (urls[clean]) return urls[clean]
    return urls[`~${clean.split('/').pop()?.toLowerCase() ?? clean}`]
  }

  /** 解析文件并暂存，等用户确认后再入库。 */
  async function stageFile(file: File, targetBankId: string | null): Promise<StagedState> {
    const repo = await getRepo()
    const parsed = await parseImportFile(file)
    const existing = targetBankId ? await repo.listQuestions(targetBankId) : []
    const state: StagedState = { ...stageQuestions(parsed, existing, file.name, parsed.errors), targetBankId }
    staged.value = state
    return state
  }

  function discardStaged(): void {
    staged.value = null
  }

  /** 确认入库：新增项写入；冲突项按 overwrite 决定跳过还是覆盖。整批记录成 ImportBatch，可撤销。 */
  async function commitStaged(overwrite: boolean): Promise<ImportBatch | null> {
    const state = staged.value
    if (!state) return null
    const repo = await getRepo()
    const now = Date.now()
    let bankId = state.targetBankId
    let bankCreated = false
    if (!bankId) {
      bankId = uid('bank')
      bankCreated = true
      const fallbackName = state.fileName.replace(/\.[^.]+$/, '') || '未命名题库'
      await repo.putBank({
        id: bankId,
        name: (state.name || fallbackName).slice(0, 60),
        subject: state.subject,
        description: state.description,
        sourceName: state.fileName,
        enabled: true,
        questionCount: 0,
        createdAt: now,
        updatedAt: now,
      })
    }

    const inserted = state.items.filter((item) => item.status === 'new')
    const conflicts = overwrite ? state.items.filter((item) => item.status === 'conflict') : []
    const rows: QuestionRow[] = [...inserted, ...conflicts].map((item) => {
      const question = item.status === 'conflict' ? mergeForOverwrite(item) : item.question
      return { ...question, bankId: bankId!, contentHash: item.hash }
    })
    if (rows.length) await repo.putQuestions(bankId, rows)

    const assets: Asset[] = state.assets.map((asset) => ({
      id: `${bankId}::${asset.path}`,
      bankId: bankId!,
      path: asset.path,
      mime: asset.mime,
      data: asset.data,
      size: Math.round((asset.data.length * 3) / 4),
    }))
    if (assets.length) await repo.putAssets(assets)

    const bank = await repo.getBank(bankId)
    const count = await repo.countQuestions(bankId)
    if (bank) await repo.putBank({ ...bank, questionCount: count, updatedAt: now })

    const batch: ImportBatch = {
      id: uid('imp'),
      bankId,
      createdAt: now,
      fileName: state.fileName,
      added: rows.length,
      skipped: state.skipped,
      conflicts: state.conflicts,
      questionIds: rows.map((row) => row.id),
      assetIds: assets.map((asset) => asset.id),
      bankCreated,
      replaced: conflicts
        .filter((item) => item.existing)
        .map((item) => ({ id: item.question.id, previous: stripRow(item.existing!) })),
    }
    await repo.putBatch(batch)
    staged.value = null
    await ensureAssets(bankId, true)
    await load()
    await selectBank(bankId)
    return batch
  }

  /** 撤销一次导入：删除新增题与资源，把被覆盖的题写回，导入时新建的空题库一并删除。 */
  async function undoBatch(batchId: string): Promise<void> {
    const batch = batches.value.find((item) => item.id === batchId)
    if (!batch) return
    const repo = await getRepo()
    if (batch.questionIds.length) await repo.deleteQuestions(batch.bankId, batch.questionIds)
    if (batch.replaced?.length) {
      const restored: QuestionRow[] = batch.replaced.map((item) => ({
        ...item.previous,
        bankId: batch.bankId,
        contentHash: contentHashOf(item.previous),
      }))
      await repo.putQuestions(batch.bankId, restored)
    }
    if (batch.assetIds.length) await repo.deleteAssets(batch.assetIds)
    const bank = await repo.getBank(batch.bankId)
    if (bank) {
      const remaining = await repo.countQuestions(batch.bankId)
      if (remaining === 0 && batch.bankCreated) await repo.deleteBank(batch.bankId)
      else await repo.putBank({ ...bank, questionCount: remaining, updatedAt: Date.now() })
    }
    await repo.deleteBatch(batchId)
    if (activeBankId.value === batch.bankId) activeBankId.value = null
    await ensureAssets(batch.bankId, true)
    await load()
  }

  /** 新建一个空题库。 */
  async function createBank(input: { name: string; subject?: string; description?: string }): Promise<Bank> {
    const repo = await getRepo()
    const now = Date.now()
    const bank: Bank = {
      id: uid('bank'),
      name: input.name.trim() || '未命名题库',
      subject: input.subject?.trim() || undefined,
      description: input.description?.trim() || undefined,
      enabled: true,
      questionCount: 0,
      createdAt: now,
      updatedAt: now,
    }
    await repo.putBank(bank)
    await load()
    return bank
  }

  /** 修改题库信息（名称 / 学科 / 简介）。 */
  async function updateBankInfo(id: string, patch: { name?: string; subject?: string; description?: string }): Promise<void> {
    const repo = await getRepo()
    const bank = await repo.getBank(id)
    if (!bank) return
    await repo.putBank({
      ...bank,
      name: patch.name?.trim() || bank.name,
      subject: patch.subject?.trim() || undefined,
      description: patch.description?.trim() || undefined,
      updatedAt: Date.now(),
    })
    await load()
  }

  async function setBankEnabled(id: string, enabled: boolean): Promise<void> {
    const repo = await getRepo()
    const bank = await repo.getBank(id)
    if (!bank) return
    await repo.putBank({ ...bank, enabled, updatedAt: Date.now() })
    await load()
  }

  async function deleteBank(id: string): Promise<void> {
    const repo = await getRepo()
    await repo.deleteBank(id)
    if (activeBankId.value === id) activeBankId.value = null
    await load()
  }

  /** 更新单题的用户数据（收藏 / 星级 / 笔记），并同步内存里的当前题库。 */
  async function updateQuestion(bankId: string, id: string, patch: Partial<Question>): Promise<void> {
    const repo = await getRepo()
    await repo.patchQuestion(bankId, id, patch)
    if (bankId === activeBankId.value) {
      const index = questions.value.findIndex((row) => row.id === id)
      if (index >= 0) questions.value[index] = { ...questions.value[index], ...patch }
    }
  }

  /** 题库页的编辑器用：直接读库里的题目（不依赖「当前题库」）。 */
  async function listBankQuestions(bankId: string): Promise<QuestionRow[]> {
    const repo = await getRepo()
    return repo.listQuestions(bankId)
  }

  async function refreshBankCount(bankId: string): Promise<void> {
    const repo = await getRepo()
    const bank = await repo.getBank(bankId)
    if (bank) await repo.putBank({ ...bank, questionCount: await repo.countQuestions(bankId), updatedAt: Date.now() })
    await load()
  }

  /**
   * 新增或修改题目（题库编辑器）。内容哈希与库内另一道题相同则返回 'duplicate'，不写库。
   * 修改时保留这道题的用户数据（收藏 / 星级 / 笔记）。
   */
  async function saveQuestion(bankId: string, question: Question): Promise<'saved' | 'duplicate'> {
    const repo = await getRepo()
    const rows = await repo.listQuestions(bankId)
    const hash = contentHashOf(question)
    if (rows.some((row) => row.contentHash === hash && row.id !== question.id)) return 'duplicate'
    const existing = rows.find((row) => row.id === question.id)
    const merged: Question = existing
      ? { ...question, favorite: existing.favorite, stars: existing.stars, note: existing.note }
      : question
    await repo.putQuestions(bankId, [{ ...merged, bankId, contentHash: hash }])
    await refreshBankCount(bankId)
    return 'saved'
  }

  /** 复制一道题（内容相同，id 不同）。 */
  async function duplicateQuestion(bankId: string, id: string): Promise<Question | null> {
    const repo = await getRepo()
    const row = await repo.getQuestion(bankId, id)
    if (!row) return null
    const copy: Question = { ...stripRow(row), id: uid('q'), favorite: false, stars: 0, note: undefined }
    await repo.putQuestions(bankId, [{ ...copy, bankId, contentHash: contentHashOf(copy) }])
    await refreshBankCount(bankId)
    return copy
  }

  /** 删除题目，连同它们的错题记录与记忆卡。 */
  async function deleteQuestions(bankId: string, ids: string[]): Promise<void> {
    if (!ids.length) return
    const repo = await getRepo()
    const keys = ids.map((questionId) => ({ bankId, questionId }))
    await repo.deleteQuestions(bankId, ids)
    await repo.deleteWrong(keys)
    await repo.deleteMemory(keys)
    await refreshBankCount(bankId)
  }

  /** 导出题库为 zip（题目 JSON 含笔记 / 收藏 / 星级，assets 资源原样带回）。 */
  async function exportBank(bankId: string): Promise<Blob> {
    const repo = await getRepo()
    const [bank, rows, assets] = await Promise.all([repo.getBank(bankId), repo.listQuestions(bankId), repo.listAssets(bankId)])
    const zip = new JSZip()
    zip.file(
      'bank.json',
      JSON.stringify(
        {
          name: bank?.name,
          subject: bank?.subject,
          description: bank?.description,
          exportedAt: Date.now(),
          questions: rows.map(stripRow),
        },
        null,
        2,
      ),
    )
    for (const asset of assets) zip.file(asset.path, asset.data, { base64: true })
    return zip.generateAsync({ type: 'blob' })
  }

  async function exportBackup(): Promise<Blob> {
    const repo = await getRepo()
    const data = await repo.exportAll()
    return new Blob([JSON.stringify(data)], { type: 'application/json' })
  }

  async function importBackup(file: File, mode: 'replace' | 'merge'): Promise<void> {
    const repo = await getRepo()
    const data = JSON.parse(await file.text()) as BackupData
    await repo.importAll(data, mode)
    activeBankId.value = null
    await load()
  }

  async function clearAll(): Promise<void> {
    const repo = await getRepo()
    await repo.clearAll()
    activeBankId.value = null
    staged.value = null
    await load()
  }

  return {
    banks,
    activeBankId,
    activeBank,
    enabledBanks,
    questions,
    assetMaps,
    batches,
    staged,
    loading,
    ready,
    load,
    selectBank,
    ensureAssets,
    assetUrl,
    stageFile,
    discardStaged,
    commitStaged,
    undoBatch,
    createBank,
    updateBankInfo,
    setBankEnabled,
    deleteBank,
    updateQuestion,
    listBankQuestions,
    saveQuestion,
    duplicateQuestion,
    deleteQuestions,
    exportBank,
    exportBackup,
    importBackup,
    clearAll,
  }
})
