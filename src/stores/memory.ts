import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getRepo } from '@/repositories'
import type { QuestionRow } from '@/repositories/types'
import type { MemoryCard, MemoryRating, PracticeConfig, PracticeRecord, Question } from '@/types/models'
import { uid } from '@/utils/hash'
import { useSettingsStore } from './settings'
import { keyOf } from './wrongbook'

export type { MemoryRating }
export interface MemoryItem {
  key: string
  bankId: string
  question: Question
}

const DAY = 86_400_000
/**
 * 艾宾浩斯遗忘曲线的复习点：学完后的第 5 分钟、30 分钟、12 小时、1 天、2 天、4 天、7 天、15 天、30 天。
 * 每在「认识」上通过一轮就走到下一个点；全部通过后每 30 天复习一次。
 */
export const CURVE = [5 * 60_000, 30 * 60_000, 12 * 3_600_000, DAY, 2 * DAY, 4 * DAY, 7 * DAY, 15 * DAY, 30 * DAY]
export const MAX_LEVEL = CURVE.length
/** 一张卡在一次复习里最多被「不认识」打回重背几回 */
const MAX_REQUEUE = 2
const SNAPSHOT_KEY = 'memorySnapshot'
const LABEL: Record<MemoryRating, string> = { again: '不认识', hard: '模糊', good: '认识' }

interface MemorySnapshot {
  v: 2
  kind: 'memory'
  config: PracticeConfig
  queue: MemoryItem[]
  pos: number
  counts: Record<MemoryRating, number>
  requeued: Record<string, number>
  startedAt: number
  sessionId: string
}

/** 某个阶段上的评价 → 新的阶段与到下次复习的间隔。 */
export function schedule(rating: MemoryRating, level: number): { level: number; interval: number } {
  if (rating === 'again') return { level: 0, interval: CURVE[0] }
  // 模糊：阶段不变，间隔退回上一轮（至少 5 分钟）
  if (rating === 'hard') return { level, interval: CURVE[Math.max(0, level - 1)] }
  return { level: Math.min(level + 1, MAX_LEVEL), interval: CURVE[Math.min(level, CURVE.length - 1)] }
}

/** 记忆持久度（0–100）：按遗忘曲线 R = e^(-t/S) 估算，约定在下次复习的时刻降到 70%。 */
export function retentionOf(card: MemoryCard, now = Date.now()): number {
  if (!card.reps) return 0
  const span = Math.max(CURVE[0], card.nextReviewAt - card.lastReviewedAt)
  const stability = span / 0.3567
  return Math.round(100 * Math.exp(-Math.max(0, now - card.lastReviewedAt) / stability))
}

/** 间隔（毫秒）→ 按钮上的文字。 */
export function formatInterval(ms: number): string {
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} 分钟后`
  if (ms < DAY) return `${Math.round(ms / 3_600_000)} 小时后`
  return `${Math.round(ms / DAY)} 天后`
}

const startOfDay = (offset: number): number => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime()
}

/**
 * 记忆模式：把题目当单词背——先只看题干回想，翻面看答案，再选「不认识 / 模糊 / 认识」，
 * 系统按艾宾浩斯遗忘曲线安排下次复习。普通练习里的对错也会喂给同一张记忆卡。
 */
export const useMemoryStore = defineStore('memory', () => {
  const settings = useSettingsStore()
  const cards = ref<Record<string, MemoryCard>>({})
  const active = ref(false)
  const config = ref<PracticeConfig | null>(null)
  const queue = ref<MemoryItem[]>([])
  const pos = ref(0)
  const revealed = ref(false)
  const counts = ref<Record<MemoryRating, number>>({ again: 0, hard: 0, good: 0 })
  const requeued = ref<Record<string, number>>({})
  const startedAt = ref(0)
  const sessionId = ref('')
  /** 练习设置页显示的今日计划 */
  const plan = ref({ due: 0, fresh: 0, hard: 0, total: 0 })
  let shownAt = Date.now()

  const current = computed(() => queue.value[pos.value] ?? null)
  const total = computed(() => queue.value.length)
  const finished = computed(() => active.value && pos.value >= queue.value.length)
  const progress = computed(() => (total.value ? Math.min(1, pos.value / total.value) : 0))

  const learned = computed(() => Object.values(cards.value).filter((card) => card.reps > 0 && !card.mastered))
  const dueCount = computed(() => learned.value.filter((card) => card.nextReviewAt <= Date.now()).length)
  const hardCount = computed(() => learned.value.filter((card) => card.lastRating === 'again' || card.lastRating === 'hard').length)
  const masteredCount = computed(() => Object.values(cards.value).filter((card) => card.mastered).length)
  const averageRetention = computed(() => (learned.value.length ? Math.round(learned.value.reduce((sum, card) => sum + retentionOf(card), 0) / learned.value.length) : 0))
  const dueTomorrowCount = computed(() => learned.value.filter((card) => card.nextReviewAt >= startOfDay(1) && card.nextReviewAt < startOfDay(2)).length)

  /** 未来 days 天每天到期的卡数（第 0 天含已逾期的）。 */
  function forecast(days = 15): { label: string; count: number }[] {
    const out: { label: string; count: number }[] = []
    for (let offset = 0; offset < days; offset++) {
      const from = startOfDay(offset)
      const to = startOfDay(offset + 1)
      const count = learned.value.filter((card) => (offset === 0 ? card.nextReviewAt < to : card.nextReviewAt >= from && card.nextReviewAt < to)).length
      const date = new Date(from)
      out.push({ label: offset === 0 ? '今天' : `${date.getMonth() + 1}/${date.getDate()}`, count })
    }
    return out
  }

  /** 各阶段的卡数（0 = 还没记住）。 */
  const stageDistribution = computed(() => {
    const buckets = Array.from({ length: MAX_LEVEL + 1 }, () => 0)
    for (const card of learned.value) buckets[Math.min(card.level, MAX_LEVEL)] += 1
    return buckets
  })

  async function load(): Promise<void> {
    const repo = await getRepo()
    cards.value = Object.fromEntries((await repo.listMemory()).map((card) => [keyOf(card.bankId, card.questionId), card]))
  }

  /** 到期的卡（越早到期越靠前）、没学过的新题、生词本（上次评「不认识 / 模糊」）。 */
  async function pool(cfg: PracticeConfig): Promise<{ due: QuestionRow[]; fresh: QuestionRow[]; hard: QuestionRow[] }> {
    const repo = await getRepo()
    const bankIds = cfg.bankId ? [cfg.bankId] : (await repo.listBanks()).filter((bank) => bank.enabled).map((bank) => bank.id)
    const now = Date.now()
    const due: { row: QuestionRow; at: number }[] = []
    const fresh: QuestionRow[] = []
    const hard: QuestionRow[] = []
    for (const bankId of bankIds) {
      for (const row of await repo.listQuestions(bankId)) {
        const card = cards.value[keyOf(row.bankId, row.id)]
        if (!card) {
          fresh.push(row)
          continue
        }
        if (card.mastered) continue
        if (card.lastRating === 'again' || card.lastRating === 'hard') hard.push(row)
        if (card.nextReviewAt <= now) due.push({ row, at: card.nextReviewAt })
      }
    }
    due.sort((a, b) => a.at - b.at)
    return { due: due.map((entry) => entry.row), fresh, hard }
  }

  /** 按学习内容（今日计划 / 生词本 / 全部）算出这一轮要背的题。 */
  async function todayPlan(cfg: PracticeConfig): Promise<{ rows: QuestionRow[]; due: number; fresh: number; hard: number }> {
    const { due, fresh, hard } = await pool(cfg)
    const scope = cfg.memoryScope ?? 'plan'
    if (scope === 'hard') return { rows: hard, due: due.length, fresh: fresh.length, hard: hard.length }
    if (scope === 'all') return { rows: [...due, ...fresh], due: due.length, fresh: fresh.length, hard: hard.length }
    const reviewLimit = settings.settings.memoryReviewPerDay || due.length
    const learnedToday = Object.values(cards.value).filter((card) => card.firstLearnedAt >= startOfDay(0)).length
    const freshQuota = Math.max(0, settings.settings.memoryNewPerDay - learnedToday)
    return { rows: [...due.slice(0, reviewLimit), ...fresh.slice(0, freshQuota)], due: due.length, fresh: fresh.length, hard: hard.length }
  }

  async function countPool(cfg: PracticeConfig): Promise<number> {
    const result = await todayPlan(cfg)
    plan.value = { due: result.due, fresh: result.fresh, hard: result.hard, total: result.rows.length }
    return result.rows.length
  }

  async function persist(): Promise<void> {
    const repo = await getRepo()
    if (!active.value || finished.value || !config.value) {
      await repo.putSettings({ [SNAPSHOT_KEY]: null })
      return
    }
    const snapshot: MemorySnapshot = {
      v: 2,
      kind: 'memory',
      config: config.value,
      queue: queue.value,
      pos: pos.value,
      counts: counts.value,
      requeued: requeued.value,
      startedAt: startedAt.value,
      sessionId: sessionId.value,
    }
    await repo.putSettings({ [SNAPSHOT_KEY]: snapshot })
  }

  async function start(cfg: PracticeConfig): Promise<boolean> {
    await load()
    const { rows } = await todayPlan(cfg)
    if (!rows.length) return false
    queue.value = rows.map((row) => ({ key: keyOf(row.bankId, row.id), bankId: row.bankId, question: { ...row } }))
    pos.value = 0
    revealed.value = false
    counts.value = { again: 0, hard: 0, good: 0 }
    requeued.value = {}
    startedAt.value = Date.now()
    sessionId.value = uid('mem')
    config.value = { ...cfg }
    active.value = true
    shownAt = Date.now()
    void persist()
    return true
  }

  /** 应用启动时恢复未完成的记忆复习（题目已被删除的会被丢掉）。 */
  async function restore(): Promise<boolean> {
    const repo = await getRepo()
    const raw = (await repo.getSettings())[SNAPSHOT_KEY] as MemorySnapshot | null | undefined
    if (!raw || raw.v !== 2 || raw.kind !== 'memory' || !raw.queue?.length) return false
    const alive: MemoryItem[] = []
    for (const item of raw.queue) {
      if (item?.question?.id && (await repo.getQuestion(item.bankId, item.question.id))) alive.push(item)
    }
    if (!alive.length || raw.pos >= alive.length) {
      await repo.putSettings({ [SNAPSHOT_KEY]: null })
      return false
    }
    const keys = new Set(alive.map((item) => item.key))
    queue.value = alive
    pos.value = Math.max(0, raw.pos)
    counts.value = { again: raw.counts?.again ?? 0, hard: raw.counts?.hard ?? 0, good: raw.counts?.good ?? 0 }
    requeued.value = Object.fromEntries(Object.entries(raw.requeued ?? {}).filter(([key]) => keys.has(key)))
    startedAt.value = raw.startedAt
    sessionId.value = raw.sessionId || uid('mem')
    config.value = raw.config
    revealed.value = false
    active.value = true
    shownAt = Date.now()
    return true
  }

  function reveal(): void {
    if (active.value && !finished.value) revealed.value = true
  }

  /** 评价按钮上显示的：按遗忘曲线，这个评价之后多久再复习。 */
  function nextLabel(rating: MemoryRating): string {
    const card = current.value ? cards.value[current.value.key] : undefined
    return formatInterval(schedule(rating, card?.level ?? 0).interval)
  }

  function applyRating(old: MemoryCard | undefined, bankId: string, questionId: string, rating: MemoryRating, now: number): MemoryCard {
    const level = old?.level ?? 0
    const next = schedule(rating, level)
    return {
      bankId,
      questionId,
      level: next.level,
      nextReviewAt: now + next.interval,
      lastReviewedAt: now,
      reps: (old?.reps ?? 0) + 1,
      lapses: (old?.lapses ?? 0) + (rating === 'again' ? 1 : 0),
      fuzzy: (old?.fuzzy ?? 0) + (rating === 'hard' ? 1 : 0),
      lastRating: rating,
      firstLearnedAt: old?.firstLearnedAt || now,
      mastered: old?.mastered ?? false,
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
    }
  }

  async function rate(rating: MemoryRating): Promise<void> {
    const item = current.value
    if (!item || !revealed.value || finished.value) return
    const repo = await getRepo()
    const now = Date.now()
    const next = applyRating(cards.value[item.key], item.bankId, item.question.id, rating, now)
    cards.value = { ...cards.value, [item.key]: next }
    await repo.putMemory(next)
    const record: PracticeRecord = {
      id: uid('rec'),
      sessionId: sessionId.value,
      bankId: item.bankId,
      questionId: item.question.id,
      mode: 'memory',
      answeredAt: now,
      correct: rating !== 'again',
      userAnswer: LABEL[rating],
      durationMs: Math.max(0, now - shownAt),
      knowledge: item.question.knowledge ?? [],
    }
    await repo.addRecords([record])
    counts.value = { ...counts.value, [rating]: counts.value[rating] + 1 }
    // 不认识：这张卡放回队尾，等会儿重背
    if (rating === 'again' && (requeued.value[item.key] ?? 0) < MAX_REQUEUE) {
      requeued.value = { ...requeued.value, [item.key]: (requeued.value[item.key] ?? 0) + 1 }
      queue.value = [...queue.value, item]
    }
    pos.value += 1
    revealed.value = false
    shownAt = Date.now()
    void persist()
  }

  /** 斩：这张已经掌握，之后不再出现。 */
  async function master(): Promise<void> {
    const item = current.value
    if (!item || finished.value) return
    const repo = await getRepo()
    const now = Date.now()
    const old = cards.value[item.key]
    const next: MemoryCard = {
      ...(old ?? applyRating(undefined, item.bankId, item.question.id, 'good', now)),
      mastered: true,
      nextReviewAt: 0,
      updatedAt: now,
    }
    cards.value = { ...cards.value, [item.key]: next }
    await repo.putMemory(next)
    pos.value += 1
    revealed.value = false
    shownAt = Date.now()
    void persist()
  }

  /** 普通练习里的对错也记到同一张记忆卡上：答对往下一个复习点走，答错回到第一个点。 */
  async function recordAnswer(key: { bankId: string; questionId: string }, correct: boolean): Promise<void> {
    const repo = await getRepo()
    const id = keyOf(key.bankId, key.questionId)
    const now = Date.now()
    const next = applyRating(cards.value[id], key.bankId, key.questionId, correct ? 'good' : 'again', now)
    cards.value = { ...cards.value, [id]: next }
    await repo.putMemory(next)
  }

  function reset(): void {
    active.value = false
    queue.value = []
    pos.value = 0
    revealed.value = false
    void persist()
  }

  return {
    cards,
    active,
    config,
    queue,
    pos,
    revealed,
    counts,
    plan,
    current,
    total,
    finished,
    progress,
    dueCount,
    hardCount,
    masteredCount,
    averageRetention,
    dueTomorrowCount,
    stageDistribution,
    forecast,
    load,
    countPool,
    start,
    restore,
    reveal,
    nextLabel,
    rate,
    master,
    recordAnswer,
    reset,
  }
})
