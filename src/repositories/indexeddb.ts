import Dexie, { type Table } from 'dexie'
import type {
  Asset,
  BackupData,
  Bank,
  ImportBatch,
  MemoryCard,
  PracticeRecord,
  PracticeSession,
  Question,
  WrongEntry,
} from '@/types/models'
import type { QuestionKey, QuestionRow, Repo } from './types'
import { contentHashOf } from '@/utils/hash'
import { plain } from '@/utils/plain'

interface SettingRow {
  key: string
  value: unknown
}

class LuminaDexie extends Dexie {
  banks!: Table<Bank, string>
  questions!: Table<QuestionRow, [string, string]>
  assets!: Table<Asset, string>
  wrongbook!: Table<WrongEntry, [string, string]>
  records!: Table<PracticeRecord, string>
  sessions!: Table<PracticeSession, string>
  batches!: Table<ImportBatch, string>
  memory!: Table<MemoryCard, [string, string]>
  settings!: Table<SettingRow, string>

  constructor() {
    super('lumina')
    this.version(1).stores({
      banks: 'id, name, updatedAt',
      questions: '[bankId+id], bankId, [bankId+contentHash]',
      assets: 'id, bankId, path',
      wrongbook: '[bankId+questionId], bankId, questionId, lastWrongAt, nextReviewAt, wrongCount',
      records: 'id, sessionId, bankId, answeredAt',
      sessions: 'id, bankId, mode, startedAt',
      batches: 'id, bankId, createdAt',
      settings: 'key',
    })
    // v2：记忆卡（间隔重复）
    this.version(2).stores({
      memory: '[bankId+questionId], bankId, nextReviewAt',
    })
  }
}

/** 浏览器端实现：IndexedDB（Dexie）。 */
export class IndexedDbRepo implements Repo {
  readonly kind = 'indexeddb' as const
  private db = new LuminaDexie()

  async init(): Promise<void> {
    await this.db.open()
  }

  async listBanks(): Promise<Bank[]> {
    const banks = await this.db.banks.toArray()
    return banks.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async getBank(id: string): Promise<Bank | undefined> {
    return this.db.banks.get(id)
  }

  async putBank(bank: Bank): Promise<void> {
    await this.db.banks.put(plain(bank))
  }

  async deleteBank(id: string): Promise<void> {
    await this.db.transaction('rw', [this.db.banks, this.db.questions, this.db.assets, this.db.wrongbook, this.db.records, this.db.sessions, this.db.batches, this.db.memory], async () => {
      await this.db.questions.where('bankId').equals(id).delete()
      await this.db.assets.where('bankId').equals(id).delete()
      await this.db.wrongbook.where('bankId').equals(id).delete()
      await this.db.records.where('bankId').equals(id).delete()
      await this.db.sessions.where('bankId').equals(id).delete()
      await this.db.batches.where('bankId').equals(id).delete()
      await this.db.memory.where('bankId').equals(id).delete()
      await this.db.banks.delete(id)
    })
  }

  async countQuestions(bankId: string): Promise<number> {
    return this.db.questions.where('bankId').equals(bankId).count()
  }

  async listQuestions(bankId: string): Promise<QuestionRow[]> {
    return this.db.questions.where('bankId').equals(bankId).toArray()
  }

  async listAllQuestions(): Promise<QuestionRow[]> {
    return this.db.questions.toArray()
  }

  async getQuestion(bankId: string, id: string): Promise<QuestionRow | undefined> {
    return this.db.questions.get([bankId, id])
  }

  async putQuestions(bankId: string, rows: QuestionRow[]): Promise<void> {
    // 写入前剥掉响应式代理：IndexedDB 的结构化克隆不接受 Proxy
    const fixed = rows.map((row) => plain({ ...row, bankId }))
    await this.db.questions.bulkPut(fixed)
  }

  async deleteQuestions(bankId: string, ids: string[]): Promise<void> {
    await this.db.questions.bulkDelete(ids.map((id) => [bankId, id] as [string, string]))
  }

  async patchQuestion(bankId: string, id: string, patch: Partial<Question>): Promise<void> {
    const row = await this.db.questions.get([bankId, id])
    if (!row) return
    await this.db.questions.put(plain({ ...row, ...patch, bankId, id }))
  }

  async putAssets(assets: Asset[]): Promise<void> {
    await this.db.assets.bulkPut(assets.map((asset) => plain(asset)))
  }

  async listAssets(bankId: string): Promise<Asset[]> {
    return this.db.assets.where('bankId').equals(bankId).toArray()
  }

  async deleteAssets(ids: string[]): Promise<void> {
    await this.db.assets.bulkDelete(ids)
  }

  async listWrong(): Promise<WrongEntry[]> {
    const all = await this.db.wrongbook.toArray()
    return all.sort((a, b) => b.lastWrongAt - a.lastWrongAt)
  }

  async getWrong(key: QuestionKey): Promise<WrongEntry | undefined> {
    return this.db.wrongbook.get([key.bankId, key.questionId])
  }

  async putWrong(entry: WrongEntry): Promise<void> {
    await this.db.wrongbook.put(plain(entry))
  }

  async deleteWrong(keys: QuestionKey[]): Promise<void> {
    await this.db.wrongbook.bulkDelete(keys.map((k) => [k.bankId, k.questionId] as [string, string]))
  }

  async listMemory(): Promise<MemoryCard[]> {
    const rows = await this.db.memory.toArray()
    // 旧版本存下的卡没有后面的字段：补上默认值
    return rows.map((card) => ({ ...card, fuzzy: card.fuzzy ?? 0, lastRating: card.lastRating ?? null, firstLearnedAt: card.firstLearnedAt ?? 0, mastered: card.mastered ?? false }))
  }

  async putMemory(card: MemoryCard): Promise<void> {
    await this.db.memory.put(plain(card))
  }

  async deleteMemory(keys: QuestionKey[]): Promise<void> {
    await this.db.memory.bulkDelete(keys.map((key) => [key.bankId, key.questionId] as [string, string]))
  }

  async addRecords(records: PracticeRecord[]): Promise<void> {
    await this.db.records.bulkPut(records.map((record) => plain(record)))
  }

  async listRecords(since?: number): Promise<PracticeRecord[]> {
    if (since === undefined) return this.db.records.toArray()
    return this.db.records.where('answeredAt').aboveOrEqual(since).toArray()
  }

  async putSession(session: PracticeSession): Promise<void> {
    await this.db.sessions.put(plain(session))
  }

  async listSessions(): Promise<PracticeSession[]> {
    const all = await this.db.sessions.toArray()
    return all.sort((a, b) => b.startedAt - a.startedAt)
  }

  async listBatches(): Promise<ImportBatch[]> {
    const all = await this.db.batches.toArray()
    return all.sort((a, b) => b.createdAt - a.createdAt)
  }

  async putBatch(batch: ImportBatch): Promise<void> {
    await this.db.batches.put(plain(batch))
  }

  async deleteBatch(id: string): Promise<void> {
    await this.db.batches.delete(id)
  }

  async getSettings(): Promise<Record<string, unknown>> {
    const rows = await this.db.settings.toArray()
    const out: Record<string, unknown> = {}
    for (const row of rows) out[row.key] = row.value
    return out
  }

  async putSettings(values: Record<string, unknown>): Promise<void> {
    await this.db.settings.bulkPut(Object.entries(values).map(([key, value]) => ({ key, value: plain(value) })))
  }

  async exportAll(): Promise<BackupData> {
    const [banks, questions, assets, wrongbook, records, sessions, memory, settings] = await Promise.all([
      this.db.banks.toArray(),
      this.db.questions.toArray(),
      this.db.assets.toArray(),
      this.db.wrongbook.toArray(),
      this.db.records.toArray(),
      this.db.sessions.toArray(),
      this.db.memory.toArray(),
      this.getSettings(),
    ])
    return { version: 1, exportedAt: Date.now(), banks, questions, assets, wrongbook, records, sessions, memory, settings }
  }

  async importAll(data: BackupData, mode: 'replace' | 'merge'): Promise<void> {
    const tables = [this.db.banks, this.db.questions, this.db.assets, this.db.wrongbook, this.db.records, this.db.sessions, this.db.memory]
    await this.db.transaction('rw', [...tables, this.db.settings], async () => {
      if (mode === 'replace') {
        await Promise.all(tables.map((t) => t.clear()))
        await this.db.settings.clear()
      }
      await this.db.banks.bulkPut(data.banks.map((bank) => plain(bank)))
      await this.db.questions.bulkPut(data.questions.map((q) => plain({ ...q, contentHash: contentHashOf(q) })))
      await this.db.assets.bulkPut(data.assets.map((asset) => plain(asset)))
      await this.db.wrongbook.bulkPut(data.wrongbook.map((entry) => plain(entry)))
      await this.db.records.bulkPut(data.records.map((record) => plain(record)))
      await this.db.sessions.bulkPut(data.sessions.map((session) => plain(session)))
      await this.db.memory.bulkPut((data.memory ?? []).map((card) => plain(card)))
      await this.db.settings.bulkPut(Object.entries(data.settings ?? {}).map(([key, value]) => ({ key, value })))
    })
  }

  async clearAll(): Promise<void> {
    const tables = [this.db.banks, this.db.questions, this.db.assets, this.db.wrongbook, this.db.records, this.db.sessions, this.db.batches, this.db.memory, this.db.settings]
    await this.db.transaction('rw', tables, async () => {
      await Promise.all(tables.map((t) => t.clear()))
    })
  }
}
