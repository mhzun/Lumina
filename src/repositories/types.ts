import type {
  Asset,
  BackupData,
  Bank,
  BankQuestion,
  ImportBatch,
  MemoryCard,
  PracticeRecord,
  PracticeSession,
  Question,
  WrongEntry,
} from '@/types/models'

/** 存储里的一行题目：带题库归属与内容哈希。 */
export interface QuestionRow extends BankQuestion {
  contentHash: string
}

export interface QuestionKey {
  bankId: string
  questionId: string
}

/**
 * 存储抽象：浏览器走 IndexedDB（Dexie），桌面 / 安卓走 SQLite（@tauri-apps/plugin-sql）。
 * 两端实现必须行为一致——上层 stores 只认这个接口。
 */
export interface Repo {
  readonly kind: 'indexeddb' | 'sqlite'
  init(): Promise<void>

  // —— 题库 ——
  listBanks(): Promise<Bank[]>
  getBank(id: string): Promise<Bank | undefined>
  putBank(bank: Bank): Promise<void>
  /** 级联删除题库下的题目、资源、错题、记录、导入批次 */
  deleteBank(id: string): Promise<void>
  countQuestions(bankId: string): Promise<number>

  // —— 题目 ——
  listQuestions(bankId: string): Promise<QuestionRow[]>
  listAllQuestions(): Promise<QuestionRow[]>
  getQuestion(bankId: string, id: string): Promise<QuestionRow | undefined>
  putQuestions(bankId: string, rows: QuestionRow[]): Promise<void>
  deleteQuestions(bankId: string, ids: string[]): Promise<void>
  patchQuestion(bankId: string, id: string, patch: Partial<Question>): Promise<void>

  // —— 资源 ——
  putAssets(assets: Asset[]): Promise<void>
  listAssets(bankId: string): Promise<Asset[]>
  deleteAssets(ids: string[]): Promise<void>

  // —— 错题本 ——
  listWrong(): Promise<WrongEntry[]>
  getWrong(key: QuestionKey): Promise<WrongEntry | undefined>
  putWrong(entry: WrongEntry): Promise<void>
  deleteWrong(keys: QuestionKey[]): Promise<void>

  // —— 记忆卡（间隔重复）——
  listMemory(): Promise<MemoryCard[]>
  putMemory(card: MemoryCard): Promise<void>
  deleteMemory(keys: QuestionKey[]): Promise<void>

  // —— 练习记录 / 会话 ——
  addRecords(records: PracticeRecord[]): Promise<void>
  listRecords(since?: number): Promise<PracticeRecord[]>
  putSession(session: PracticeSession): Promise<void>
  listSessions(): Promise<PracticeSession[]>

  // —— 导入批次（撤销用）——
  listBatches(): Promise<ImportBatch[]>
  putBatch(batch: ImportBatch): Promise<void>
  deleteBatch(id: string): Promise<void>

  // —— 设置 ——
  getSettings(): Promise<Record<string, unknown>>
  putSettings(values: Record<string, unknown>): Promise<void>

  // —— 备份 ——
  exportAll(): Promise<BackupData>
  importAll(data: BackupData, mode: 'replace' | 'merge'): Promise<void>
  clearAll(): Promise<void>
}
