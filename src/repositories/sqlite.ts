import Database from '@tauri-apps/plugin-sql'
import type {
  Asset,
  BackupData,
  Bank,
  ExamFields,
  ImportBatch,
  MemoryCard,
  PracticeConfig,
  PracticeRecord,
  PracticeSession,
  Question,
  QuestionOption,
  WrongEntry,
} from '@/types/models'
import type { QuestionKey, QuestionRow, Repo } from './types'
import { contentHashOf } from '@/utils/hash'

type Row = Record<string, unknown>

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS banks (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, subject TEXT, description TEXT, source_name TEXT,
    enabled INTEGER NOT NULL DEFAULT 1, question_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS questions (
    bank_id TEXT NOT NULL, id TEXT NOT NULL, type TEXT NOT NULL, stem TEXT NOT NULL,
    options TEXT, answer TEXT NOT NULL, explanation TEXT, knowledge TEXT, difficulty INTEGER,
    source TEXT, note TEXT, assets TEXT, favorite INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0, exam TEXT, content_hash TEXT NOT NULL,
    PRIMARY KEY (bank_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_questions_bank ON questions(bank_id)`,
  `CREATE INDEX IF NOT EXISTS idx_questions_hash ON questions(bank_id, content_hash)`,
  `CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY, bank_id TEXT NOT NULL, path TEXT NOT NULL, mime TEXT NOT NULL,
    data TEXT NOT NULL, size INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_assets_bank ON assets(bank_id)`,
  `CREATE TABLE IF NOT EXISTS wrongbook (
    bank_id TEXT NOT NULL, question_id TEXT NOT NULL, wrong_count INTEGER NOT NULL,
    last_wrong_at INTEGER NOT NULL, last_answer TEXT, correct_streak INTEGER NOT NULL DEFAULT 0,
    review_level INTEGER NOT NULL DEFAULT 0, next_review_at INTEGER NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY (bank_id, question_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wrong_due ON wrongbook(next_review_at)`,
  `CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL, bank_id TEXT NOT NULL, question_id TEXT NOT NULL,
    mode TEXT NOT NULL, answered_at INTEGER NOT NULL, correct INTEGER NOT NULL,
    user_answer TEXT, duration_ms INTEGER NOT NULL, knowledge TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_records_time ON records(answered_at)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, bank_id TEXT, mode TEXT NOT NULL, started_at INTEGER NOT NULL,
    finished_at INTEGER, total INTEGER NOT NULL, answered INTEGER NOT NULL, correct INTEGER NOT NULL,
    config TEXT NOT NULL, question_ids TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS import_batches (
    id TEXT PRIMARY KEY, bank_id TEXT NOT NULL, created_at INTEGER NOT NULL, file_name TEXT,
    added INTEGER NOT NULL, skipped INTEGER NOT NULL, conflicts INTEGER NOT NULL,
    question_ids TEXT NOT NULL, asset_ids TEXT NOT NULL, bank_created INTEGER NOT NULL, replaced TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS memory (
    bank_id TEXT NOT NULL, question_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0,
    next_review_at INTEGER NOT NULL, last_reviewed_at INTEGER NOT NULL,
    reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0,
    fuzzy INTEGER NOT NULL DEFAULT 0, last_rating TEXT, first_learned_at INTEGER NOT NULL DEFAULT 0,
    mastered INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY (bank_id, question_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_memory_due ON memory(next_review_at)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
]

function parseJson<T>(text: unknown): T | undefined {
  if (text === null || text === undefined || text === '') return undefined
  try {
    return JSON.parse(String(text)) as T
  } catch {
    return undefined
  }
}

function toJson(value: unknown): string | null {
  return value === undefined || value === null ? null : JSON.stringify(value)
}

function text(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value)
}

function rowToBank(r: Row): Bank {
  return {
    id: String(r.id),
    name: String(r.name),
    subject: text(r.subject),
    description: text(r.description),
    sourceName: text(r.source_name),
    enabled: Number(r.enabled) === 1,
    questionCount: Number(r.question_count),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }
}

function rowToQuestion(r: Row): QuestionRow {
  return {
    bankId: String(r.bank_id),
    id: String(r.id),
    type: r.type as Question['type'],
    stem: String(r.stem ?? ''),
    options: parseJson<QuestionOption[]>(r.options),
    answer: parseJson<string | string[]>(r.answer) ?? '',
    explanation: text(r.explanation),
    knowledge: parseJson<string[]>(r.knowledge),
    difficulty: r.difficulty === null || r.difficulty === undefined ? undefined : (Number(r.difficulty) as 1 | 2 | 3),
    source: text(r.source),
    note: text(r.note),
    assets: parseJson<string[]>(r.assets),
    favorite: Number(r.favorite) === 1,
    stars: (Number(r.stars) || 0) as 0 | 1 | 2 | 3,
    exam: parseJson<ExamFields>(r.exam),
    contentHash: String(r.content_hash),
  }
}

function rowToWrong(r: Row): WrongEntry {
  return {
    bankId: String(r.bank_id),
    questionId: String(r.question_id),
    wrongCount: Number(r.wrong_count),
    lastWrongAt: Number(r.last_wrong_at),
    lastAnswer: String(r.last_answer ?? ''),
    correctStreak: Number(r.correct_streak),
    reviewLevel: Number(r.review_level),
    nextReviewAt: Number(r.next_review_at),
    resolved: Number(r.resolved) === 1,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }
}

function rowToRecord(r: Row): PracticeRecord {
  return {
    id: String(r.id),
    sessionId: String(r.session_id),
    bankId: String(r.bank_id),
    questionId: String(r.question_id),
    mode: r.mode as PracticeRecord['mode'],
    answeredAt: Number(r.answered_at),
    correct: Number(r.correct) === 1,
    userAnswer: String(r.user_answer ?? ''),
    durationMs: Number(r.duration_ms),
    knowledge: parseJson<string[]>(r.knowledge) ?? [],
  }
}

function rowToSession(r: Row): PracticeSession {
  return {
    id: String(r.id),
    bankId: text(r.bank_id) ?? null,
    mode: r.mode as PracticeSession['mode'],
    startedAt: Number(r.started_at),
    finishedAt: r.finished_at === null || r.finished_at === undefined ? null : Number(r.finished_at),
    total: Number(r.total),
    answered: Number(r.answered),
    correct: Number(r.correct),
    config: parseJson<PracticeConfig>(r.config) as PracticeConfig,
    questionIds: parseJson<string[]>(r.question_ids) ?? [],
  }
}

function rowToBatch(r: Row): ImportBatch {
  return {
    id: String(r.id),
    bankId: String(r.bank_id),
    createdAt: Number(r.created_at),
    fileName: String(r.file_name ?? ''),
    added: Number(r.added),
    skipped: Number(r.skipped),
    conflicts: Number(r.conflicts),
    questionIds: parseJson<string[]>(r.question_ids) ?? [],
    assetIds: parseJson<string[]>(r.asset_ids) ?? [],
    bankCreated: Number(r.bank_created) === 1,
    replaced: parseJson<ImportBatch['replaced']>(r.replaced) ?? [],
  }
}

const placeholders = (count: number): string => Array.from({ length: count }, (_, i) => `$${i + 1}`).join(',')

/** 桌面 / 安卓实现：SQLite（@tauri-apps/plugin-sql）。 */
export class SqliteRepo implements Repo {
  readonly kind = 'sqlite' as const
  private db!: Database

  async init(): Promise<void> {
    this.db = await Database.load('sqlite:lumina.db')
    for (const statement of SCHEMA) await this.db.execute(statement)
    // 旧版本建过的 memory 表没有后面的列：逐个补上（已存在时会报错，忽略即可）
    for (const column of ['fuzzy INTEGER NOT NULL DEFAULT 0', 'last_rating TEXT', 'first_learned_at INTEGER NOT NULL DEFAULT 0', 'mastered INTEGER NOT NULL DEFAULT 0']) {
      try {
        await this.db.execute(`ALTER TABLE memory ADD COLUMN ${column}`)
      } catch {
        // 列已存在
      }
    }
  }

  private async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    // 插件的 select<T> 里 T 就是「行数组」的类型
    return this.db.select<T[]>(sql, params)
  }

  private async one<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const rows = await this.db.select<T[]>(sql, params)
    return rows[0]
  }

  private async run(sql: string, params: unknown[] = []): Promise<void> {
    await this.db.execute(sql, params)
  }

  async listBanks(): Promise<Bank[]> {
    const rows = await this.all<Row>('SELECT * FROM banks ORDER BY updated_at DESC')
    return rows.map(rowToBank)
  }

  async getBank(id: string): Promise<Bank | undefined> {
    const row = await this.one<Row>('SELECT * FROM banks WHERE id = $1', [id])
    return row ? rowToBank(row) : undefined
  }

  async putBank(bank: Bank): Promise<void> {
    await this.run(
      `INSERT INTO banks (id, name, subject, description, source_name, enabled, question_count, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, subject=excluded.subject, description=excluded.description,
         source_name=excluded.source_name, enabled=excluded.enabled, question_count=excluded.question_count,
         updated_at=excluded.updated_at`,
      [bank.id, bank.name, bank.subject ?? null, bank.description ?? null, bank.sourceName ?? null, bank.enabled ? 1 : 0, bank.questionCount, bank.createdAt, bank.updatedAt],
    )
  }

  async deleteBank(id: string): Promise<void> {
    for (const table of ['questions', 'assets', 'wrongbook', 'records', 'sessions', 'import_batches', 'memory']) {
      await this.run(`DELETE FROM ${table} WHERE bank_id = $1`, [id])
    }
    await this.run('DELETE FROM banks WHERE id = $1', [id])
  }

  async countQuestions(bankId: string): Promise<number> {
    const row = await this.one<{ n: number }>('SELECT COUNT(*) AS n FROM questions WHERE bank_id = $1', [bankId])
    return Number(row?.n ?? 0)
  }

  async listQuestions(bankId: string): Promise<QuestionRow[]> {
    const rows = await this.all<Row>('SELECT * FROM questions WHERE bank_id = $1', [bankId])
    return rows.map(rowToQuestion)
  }

  async listAllQuestions(): Promise<QuestionRow[]> {
    const rows = await this.all<Row>('SELECT * FROM questions')
    return rows.map(rowToQuestion)
  }

  async getQuestion(bankId: string, id: string): Promise<QuestionRow | undefined> {
    const row = await this.one<Row>('SELECT * FROM questions WHERE bank_id = $1 AND id = $2', [bankId, id])
    return row ? rowToQuestion(row) : undefined
  }

  async putQuestions(bankId: string, rows: QuestionRow[]): Promise<void> {
    for (const q of rows) {
      await this.run(
        `INSERT INTO questions (bank_id,id,type,stem,options,answer,explanation,knowledge,difficulty,source,note,assets,favorite,stars,exam,content_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT(bank_id,id) DO UPDATE SET type=excluded.type, stem=excluded.stem, options=excluded.options,
           answer=excluded.answer, explanation=excluded.explanation, knowledge=excluded.knowledge,
           difficulty=excluded.difficulty, source=excluded.source, note=excluded.note, assets=excluded.assets,
           favorite=excluded.favorite, stars=excluded.stars, exam=excluded.exam, content_hash=excluded.content_hash`,
        [
          bankId,
          q.id,
          q.type,
          q.stem,
          toJson(q.options),
          JSON.stringify(q.answer ?? ''),
          q.explanation ?? null,
          toJson(q.knowledge),
          q.difficulty ?? null,
          q.source ?? null,
          q.note ?? null,
          toJson(q.assets),
          q.favorite ? 1 : 0,
          q.stars ?? 0,
          toJson(q.exam),
          q.contentHash,
        ],
      )
    }
  }

  async deleteQuestions(bankId: string, ids: string[]): Promise<void> {
    if (!ids.length) return
    // 占位符从 $2 开始：$1 是 bank_id
    const list = ids.map((_, i) => `$${i + 2}`).join(',')
    await this.run(`DELETE FROM questions WHERE bank_id = $1 AND id IN (${list})`, [bankId, ...ids])
  }

  async patchQuestion(bankId: string, id: string, patch: Partial<Question>): Promise<void> {
    const row = await this.getQuestion(bankId, id)
    if (!row) return
    await this.putQuestions(bankId, [{ ...row, ...patch, bankId, id }])
  }

  async putAssets(assets: Asset[]): Promise<void> {
    for (const a of assets) {
      await this.run(
        `INSERT INTO assets (id,bank_id,path,mime,data,size) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT(id) DO UPDATE SET mime=excluded.mime, data=excluded.data, size=excluded.size`,
        [a.id, a.bankId, a.path, a.mime, a.data, a.size],
      )
    }
  }

  async listAssets(bankId: string): Promise<Asset[]> {
    const rows = await this.all<Row>('SELECT * FROM assets WHERE bank_id = $1', [bankId])
    return rows.map((r) => ({
      id: String(r.id),
      bankId: String(r.bank_id),
      path: String(r.path),
      mime: String(r.mime),
      data: String(r.data),
      size: Number(r.size),
    }))
  }

  async deleteAssets(ids: string[]): Promise<void> {
    if (!ids.length) return
    await this.run(`DELETE FROM assets WHERE id IN (${placeholders(ids.length)})`, ids)
  }

  async listWrong(): Promise<WrongEntry[]> {
    const rows = await this.all<Row>('SELECT * FROM wrongbook ORDER BY last_wrong_at DESC')
    return rows.map(rowToWrong)
  }

  async getWrong(key: QuestionKey): Promise<WrongEntry | undefined> {
    const row = await this.one<Row>('SELECT * FROM wrongbook WHERE bank_id = $1 AND question_id = $2', [key.bankId, key.questionId])
    return row ? rowToWrong(row) : undefined
  }

  async putWrong(entry: WrongEntry): Promise<void> {
    await this.run(
      `INSERT INTO wrongbook (bank_id,question_id,wrong_count,last_wrong_at,last_answer,correct_streak,review_level,next_review_at,resolved,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(bank_id,question_id) DO UPDATE SET wrong_count=excluded.wrong_count, last_wrong_at=excluded.last_wrong_at,
         last_answer=excluded.last_answer, correct_streak=excluded.correct_streak, review_level=excluded.review_level,
         next_review_at=excluded.next_review_at, resolved=excluded.resolved, updated_at=excluded.updated_at`,
      [
        entry.bankId,
        entry.questionId,
        entry.wrongCount,
        entry.lastWrongAt,
        entry.lastAnswer,
        entry.correctStreak,
        entry.reviewLevel,
        entry.nextReviewAt,
        entry.resolved ? 1 : 0,
        entry.createdAt,
        entry.updatedAt,
      ],
    )
  }

  async deleteWrong(keys: QuestionKey[]): Promise<void> {
    for (const key of keys) {
      await this.run('DELETE FROM wrongbook WHERE bank_id = $1 AND question_id = $2', [key.bankId, key.questionId])
    }
  }

  async listMemory(): Promise<MemoryCard[]> {
    const rows = await this.all<Row>('SELECT * FROM memory')
    return rows.map((r) => ({
      bankId: String(r.bank_id),
      questionId: String(r.question_id),
      level: Number(r.level),
      nextReviewAt: Number(r.next_review_at),
      lastReviewedAt: Number(r.last_reviewed_at),
      reps: Number(r.reps),
      lapses: Number(r.lapses),
      fuzzy: Number(r.fuzzy ?? 0),
      lastRating: (text(r.last_rating) as MemoryCard['lastRating']) ?? null,
      firstLearnedAt: Number(r.first_learned_at ?? 0),
      mastered: Number(r.mastered ?? 0) === 1,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    }))
  }

  async putMemory(card: MemoryCard): Promise<void> {
    await this.run(
      `INSERT INTO memory (bank_id,question_id,level,next_review_at,last_reviewed_at,reps,lapses,fuzzy,last_rating,first_learned_at,mastered,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT(bank_id,question_id) DO UPDATE SET level=excluded.level, next_review_at=excluded.next_review_at,
         last_reviewed_at=excluded.last_reviewed_at, reps=excluded.reps, lapses=excluded.lapses, fuzzy=excluded.fuzzy,
         last_rating=excluded.last_rating, first_learned_at=excluded.first_learned_at, mastered=excluded.mastered,
         updated_at=excluded.updated_at`,
      [
        card.bankId,
        card.questionId,
        card.level,
        card.nextReviewAt,
        card.lastReviewedAt,
        card.reps,
        card.lapses,
        card.fuzzy,
        card.lastRating ?? null,
        card.firstLearnedAt,
        card.mastered ? 1 : 0,
        card.createdAt,
        card.updatedAt,
      ],
    )
  }

  async deleteMemory(keys: QuestionKey[]): Promise<void> {
    for (const key of keys) {
      await this.run('DELETE FROM memory WHERE bank_id = $1 AND question_id = $2', [key.bankId, key.questionId])
    }
  }

  async addRecords(records: PracticeRecord[]): Promise<void> {
    for (const r of records) {
      await this.run(
        `INSERT INTO records (id,session_id,bank_id,question_id,mode,answered_at,correct,user_answer,duration_ms,knowledge)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT(id) DO UPDATE SET correct=excluded.correct, user_answer=excluded.user_answer`,
        [r.id, r.sessionId, r.bankId, r.questionId, r.mode, r.answeredAt, r.correct ? 1 : 0, r.userAnswer, r.durationMs, toJson(r.knowledge)],
      )
    }
  }

  async listRecords(since?: number): Promise<PracticeRecord[]> {
    const rows = since === undefined ? await this.all<Row>('SELECT * FROM records') : await this.all<Row>('SELECT * FROM records WHERE answered_at >= $1', [since])
    return rows.map(rowToRecord)
  }

  async putSession(session: PracticeSession): Promise<void> {
    await this.run(
      `INSERT INTO sessions (id,bank_id,mode,started_at,finished_at,total,answered,correct,config,question_ids)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT(id) DO UPDATE SET finished_at=excluded.finished_at, total=excluded.total,
         answered=excluded.answered, correct=excluded.correct`,
      [
        session.id,
        session.bankId,
        session.mode,
        session.startedAt,
        session.finishedAt,
        session.total,
        session.answered,
        session.correct,
        JSON.stringify(session.config),
        JSON.stringify(session.questionIds),
      ],
    )
  }

  async listSessions(): Promise<PracticeSession[]> {
    const rows = await this.all<Row>('SELECT * FROM sessions ORDER BY started_at DESC')
    return rows.map(rowToSession)
  }

  async listBatches(): Promise<ImportBatch[]> {
    const rows = await this.all<Row>('SELECT * FROM import_batches ORDER BY created_at DESC')
    return rows.map(rowToBatch)
  }

  async putBatch(batch: ImportBatch): Promise<void> {
    await this.run(
      `INSERT INTO import_batches (id,bank_id,created_at,file_name,added,skipped,conflicts,question_ids,asset_ids,bank_created,replaced)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(id) DO UPDATE SET added=excluded.added, skipped=excluded.skipped, conflicts=excluded.conflicts`,
      [
        batch.id,
        batch.bankId,
        batch.createdAt,
        batch.fileName,
        batch.added,
        batch.skipped,
        batch.conflicts,
        JSON.stringify(batch.questionIds),
        JSON.stringify(batch.assetIds),
        batch.bankCreated ? 1 : 0,
        toJson(batch.replaced),
      ],
    )
  }

  async deleteBatch(id: string): Promise<void> {
    await this.run('DELETE FROM import_batches WHERE id = $1', [id])
  }

  async getSettings(): Promise<Record<string, unknown>> {
    const rows = await this.all<{ key: string; value: string }>('SELECT key, value FROM settings')
    const out: Record<string, unknown> = {}
    for (const row of rows) out[row.key] = parseJson<unknown>(row.value)
    return out
  }

  async putSettings(values: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(values)) {
      await this.run('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value ?? null)])
    }
  }

  async exportAll(): Promise<BackupData> {
    const [banks, questions, wrongbook, records, sessions, memory, settings] = await Promise.all([
      this.listBanks(),
      this.listAllQuestions(),
      this.listWrong(),
      this.listRecords(),
      this.listSessions(),
      this.listMemory(),
      this.getSettings(),
    ])
    const assets = await this.all<Row>('SELECT * FROM assets')
    return {
      version: 1,
      exportedAt: Date.now(),
      banks,
      questions,
      assets: assets.map((r) => ({ id: String(r.id), bankId: String(r.bank_id), path: String(r.path), mime: String(r.mime), data: String(r.data), size: Number(r.size) })),
      wrongbook,
      records,
      sessions,
      memory,
      settings,
    }
  }

  async importAll(data: BackupData, mode: 'replace' | 'merge'): Promise<void> {
    if (mode === 'replace') await this.clearAll()
    for (const bank of data.banks) await this.putBank(bank)
    const byBank = new Map<string, QuestionRow[]>()
    for (const q of data.questions) {
      const list = byBank.get(q.bankId) ?? []
      list.push({ ...q, contentHash: contentHashOf(q) })
      byBank.set(q.bankId, list)
    }
    for (const [bankId, rows] of byBank) await this.putQuestions(bankId, rows)
    if (data.assets?.length) await this.putAssets(data.assets)
    for (const entry of data.wrongbook ?? []) await this.putWrong(entry)
    if (data.records?.length) await this.addRecords(data.records)
    for (const session of data.sessions ?? []) await this.putSession(session)
    for (const card of data.memory ?? []) await this.putMemory(card)
    if (data.settings) await this.putSettings(data.settings)
  }

  async clearAll(): Promise<void> {
    for (const table of ['banks', 'questions', 'assets', 'wrongbook', 'records', 'sessions', 'import_batches', 'memory', 'settings']) {
      await this.run(`DELETE FROM ${table}`)
    }
  }
}
