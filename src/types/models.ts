/**
 * Lumina 数据模型。
 *
 * 练习是本阶段唯一实现的功能；`exam` 字段为考试模式预留（下一阶段启用），本阶段只存储不消费。
 */

export type QuestionType = 'single' | 'multiple' | 'judge' | 'fill' | 'qa'

export interface QuestionOption {
  key: string
  text: string
}

/** 考试模式预留字段。 */
export interface ExamFields {
  /** 该题分值 */
  score?: number
  /** 所属试卷 */
  paperId?: string
  /** 所属大题 / 章节 */
  section?: string
  /** 卷内顺序 */
  order?: number
  /** 是否必答 */
  required?: boolean
}

export interface Question {
  id: string
  type: QuestionType
  stem: string
  options?: QuestionOption[]
  answer: string | string[]
  /** 可空 → 触发「问 AI 要解析」 */
  explanation?: string
  knowledge?: string[]
  difficulty?: 1 | 2 | 3
  source?: string
  /** 用户笔记（Markdown），随导入导出保留 */
  note?: string
  /** 图片资源相对路径（题库 zip 内 assets/ 下的文件） */
  assets?: string[]

  // —— 用户数据，随题目一起存储 ——
  favorite?: boolean
  /** 1-3 星标记，0 / undefined 表示未标记 */
  stars?: 0 | 1 | 2 | 3

  // —— 考试模式预留 ——
  exam?: ExamFields
}

/** 带题库归属的题目（跨题库场景：错题练习、收藏练习）。 */
export interface BankQuestion extends Question {
  bankId: string
}

export interface Bank {
  id: string
  name: string
  /** 学科，用于「问 AI」提示词 */
  subject?: string
  description?: string
  /** 导入来源文件名 */
  sourceName?: string
  enabled: boolean
  questionCount: number
  createdAt: number
  updatedAt: number
}

export interface Asset {
  /** `${bankId}::${path}` */
  id: string
  bankId: string
  path: string
  mime: string
  /** base64 */
  data: string
  size: number
}

/** 错题本条目：主键为 (bankId, questionId)。 */
export interface WrongEntry {
  bankId: string
  questionId: string
  wrongCount: number
  lastWrongAt: number
  /** 最近一次所选的错误答案（展示用） */
  lastAnswer: string
  /** 连续答对次数 */
  correctStreak: number
  /** 间隔重复阶段，0 起 */
  reviewLevel: number
  /** 下次复习时间戳；0 表示已掌握 */
  nextReviewAt: number
  resolved: boolean
  createdAt: number
  updatedAt: number
}

export type PracticeMode = 'sequential' | 'random' | 'wrong' | 'favorite' | 'memory'

export interface PracticeConfig {
  mode: PracticeMode
  bankId: string | null
  /** 0 = 全部 */
  count: number
  shuffleOptions: boolean
  /** 每题限时秒数，0 = 不限时 */
  timed: number
  showExplanation: boolean
  /** 记忆模式学什么：今日计划（到期复习 + 新学）/ 生词本 / 全部 */
  memoryScope?: MemoryScope
}

export interface PracticeSession {
  id: string
  bankId: string | null
  mode: PracticeMode
  startedAt: number
  finishedAt: number | null
  total: number
  answered: number
  correct: number
  config: PracticeConfig
  questionIds: string[]
}

export type MemoryRating = 'again' | 'hard' | 'good'
export type MemoryScope = 'plan' | 'hard' | 'all'

/** 记忆卡：艾宾浩斯遗忘曲线上的一个知识点。主键为 (bankId, questionId)。 */
export interface MemoryCard {
  bankId: string
  questionId: string
  /** 艾宾浩斯阶段：0 = 还没记住；1…9 = 已通过第几轮复习（复习点：5 分钟、30 分钟、12 小时、1 天、2 天、4 天、7 天、15 天、30 天） */
  level: number
  /** 下次复习时间戳 */
  nextReviewAt: number
  lastReviewedAt: number
  /** 复习次数 */
  reps: number
  /** 评为「不认识」的次数 */
  lapses: number
  /** 评为「模糊」的次数 */
  fuzzy: number
  /** 最近一次评价 */
  lastRating: MemoryRating | null
  /** 第一次学的时间（统计「今日新学」用） */
  firstLearnedAt: number
  /** 已斩：掌握了，不再出现 */
  mastered: boolean
  createdAt: number
  updatedAt: number
}

export interface PracticeRecord {
  id: string
  sessionId: string
  bankId: string
  questionId: string
  mode: PracticeMode
  answeredAt: number
  correct: boolean
  userAnswer: string
  durationMs: number
  /** 冗余存储知识点，便于薄弱点统计 */
  knowledge: string[]
}

/** 一次导入的批次，撤销时按它删除。 */
export interface ImportBatch {
  id: string
  bankId: string
  createdAt: number
  fileName: string
  added: number
  skipped: number
  conflicts: number
  questionIds: string[]
  assetIds: string[]
  /** 本次导入是否新建了题库（撤销时一并删除空题库） */
  bankCreated: boolean
  /** 覆盖冲突题时，被替换掉的原题（撤销时写回） */
  replaced?: { id: string; previous: Question }[]
}

export type GlassStrength = 'high' | 'medium' | 'off'
export type ThemeMode = 'system' | 'light' | 'dark'

export interface AppSettings {
  glassStrength: GlassStrength
  theme: ThemeMode
  /** 自定义壁纸（JPEG data URL），空串表示用默认背景 */
  wallpaper: string
  /** 默认练习配置 */
  defaultCount: number
  defaultShuffleOptions: boolean
  defaultTimed: number
  defaultShowExplanation: boolean
  /** 每日目标题量（首页「今天的目标」） */
  dailyGoal: number
  /** 记忆模式：每天新学多少题 */
  memoryNewPerDay: number
  /** 记忆模式：每天最多复习多少张到期的卡（0 = 不限） */
  memoryReviewPerDay: number
  /** 「问 AI」提示词里的学科，留空则取题库学科 */
  aiSubject: string
  /** 统计页薄弱知识点 Top N */
  weakTopN: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  glassStrength: 'high',
  theme: 'system',
  wallpaper: '',
  defaultCount: 20,
  defaultShuffleOptions: false,
  defaultTimed: 0,
  defaultShowExplanation: true,
  dailyGoal: 30,
  memoryNewPerDay: 20,
  memoryReviewPerDay: 200,
  aiSubject: '',
  weakTopN: 8,
}

/** 整库备份（导出 / 恢复）。 */
export interface BackupData {
  version: 1
  exportedAt: number
  banks: Bank[]
  questions: BankQuestion[]
  assets: Asset[]
  wrongbook: WrongEntry[]
  records: PracticeRecord[]
  sessions: PracticeSession[]
  memory?: MemoryCard[]
  settings: Record<string, unknown>
}
