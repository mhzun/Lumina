import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getRepo } from '@/repositories'
import type { QuestionRow } from '@/repositories/types'
import type { PracticeConfig, PracticeRecord, PracticeSession, Question } from '@/types/models'
import { uid } from '@/utils/hash'
import { judgeAnswer, prepareQuestion } from '@/utils/practice'
import { useMemoryStore } from './memory'
import { keyOf, useWrongbookStore } from './wrongbook'

export interface SessionItem {
  key: string
  bankId: string
  question: Question
}

export interface AnswerState {
  userAnswer: string
  correct: boolean
  answeredAt: number
  durationMs: number
  /** 问答题由用户自评 */
  selfJudged?: boolean
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 进行中的练习会随时存一份快照（设置表里），应用崩溃或刷新后据此恢复。 */
const SNAPSHOT_KEY = 'practiceSnapshot'

interface Snapshot {
  v: 1
  kind: 'practice'
  session: PracticeSession
  items: SessionItem[]
  index: number
  answers: Record<string, AnswerState>
  flags: string[]
  savedAt: number
}

export const usePracticeStore = defineStore('practice', () => {
  const session = ref<PracticeSession | null>(null)
  const items = ref<SessionItem[]>([])
  const index = ref(0)
  const answers = ref<Record<string, AnswerState>>({})
  const flags = ref<string[]>([])
  const timeLeft = ref(0)
  const questionStartedAt = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | null = null

  const current = computed(() => items.value[index.value] ?? null)
  const currentAnswer = computed(() => (current.value ? (answers.value[current.value.key] ?? null) : null))
  const answeredCount = computed(() => Object.keys(answers.value).length)
  const correctCount = computed(() => Object.values(answers.value).filter((answer) => answer.correct).length)
  const finished = computed(() => !!session.value?.finishedAt)
  const progress = computed(() => (items.value.length ? (index.value + 1) / items.value.length : 0))

  function stopTimer(): void {
    if (timer) clearInterval(timer)
    timer = null
    timeLeft.value = 0
  }

  function startTimer(): void {
    stopTimer()
    const seconds = session.value?.config.timed ?? 0
    if (!seconds || finished.value) return
    timeLeft.value = seconds
    timer = setInterval(() => {
      timeLeft.value -= 1
      if (timeLeft.value <= 0) {
        stopTimer()
        void submit('超时未答')
      }
    }, 1000)
  }

  /** 把进行中的练习写进设置表；没有进行中的练习就清掉。 */
  async function persist(): Promise<void> {
    const repo = await getRepo()
    const active = session.value
    if (!active || active.finishedAt) {
      await repo.putSettings({ [SNAPSHOT_KEY]: null })
      return
    }
    const snapshot: Snapshot = { v: 1, kind: 'practice', session: active, items: items.value, index: index.value, answers: answers.value, flags: flags.value, savedAt: Date.now() }
    await repo.putSettings({ [SNAPSHOT_KEY]: snapshot })
  }

  /**
   * 应用启动时调用：有未完成的练习快照就恢复（题目已被删除的会被丢掉），返回是否恢复了会话。
   * 快照里存的是抽好的题目本身，所以选项顺序、已作答记录、疑难点标记都原样回来。
   */
  async function restore(): Promise<boolean> {
    const repo = await getRepo()
    const raw = (await repo.getSettings())[SNAPSHOT_KEY] as Snapshot | null | undefined
    if (!raw || raw.v !== 1 || raw.kind !== 'practice' || !raw.session || raw.session.finishedAt) return false
    const alive: SessionItem[] = []
    for (const item of raw.items ?? []) {
      if (!item?.key || !item.question?.id) continue
      if (await repo.getQuestion(item.bankId, item.question.id)) alive.push(item)
    }
    if (!alive.length) {
      await repo.putSettings({ [SNAPSHOT_KEY]: null })
      return false
    }
    const keys = new Set(alive.map((item) => item.key))
    session.value = { ...raw.session, total: alive.length }
    items.value = alive
    index.value = Math.min(Math.max(0, raw.index ?? 0), alive.length - 1)
    answers.value = Object.fromEntries(Object.entries(raw.answers ?? {}).filter(([key]) => keys.has(key)))
    flags.value = (raw.flags ?? []).filter((key) => keys.has(key))
    questionStartedAt.value = Date.now()
    startTimer()
    return true
  }

  async function collectPool(config: PracticeConfig): Promise<QuestionRow[]> {
    const repo = await getRepo()
    if (config.mode === 'wrong') {
      const entries = (await repo.listWrong())
        .filter((entry) => !entry.resolved && (!config.bankId || entry.bankId === config.bankId))
        .sort((a, b) => a.nextReviewAt - b.nextReviewAt || b.lastWrongAt - a.lastWrongAt)
      const idsByBank = new Map<string, Set<string>>()
      for (const entry of entries) {
        const set = idsByBank.get(entry.bankId) ?? new Set<string>()
        set.add(entry.questionId)
        idsByBank.set(entry.bankId, set)
      }
      const rows: QuestionRow[] = []
      for (const [bankId, ids] of idsByBank) {
        const bankRows = await repo.listQuestions(bankId)
        const order = new Map([...ids].map((id, i) => [id, i]))
        rows.push(...bankRows.filter((row) => order.has(row.id)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)))
      }
      return rows
    }
    if (config.mode === 'favorite') {
      const bankIds = config.bankId ? [config.bankId] : (await repo.listBanks()).filter((bank) => bank.enabled).map((bank) => bank.id)
      const rows: QuestionRow[] = []
      for (const bankId of bankIds) rows.push(...(await repo.listQuestions(bankId)).filter((row) => row.favorite))
      return rows
    }
    const bankId = config.bankId ?? (await repo.listBanks()).find((bank) => bank.enabled)?.id
    if (!bankId) return []
    const rows = await repo.listQuestions(bankId)
    return config.mode === 'random' ? shuffle(rows) : rows
  }

  async function begin(picked: QuestionRow[], config: PracticeConfig): Promise<boolean> {
    if (!picked.length) {
      session.value = null
      items.value = []
      return false
    }
    const now = Date.now()
    const next: PracticeSession = {
      id: uid('ses'),
      bankId: config.bankId,
      mode: config.mode,
      startedAt: now,
      finishedAt: null,
      total: picked.length,
      answered: 0,
      correct: 0,
      config: { ...config },
      questionIds: picked.map((row) => row.id),
    }
    session.value = next
    items.value = picked.map((row) => ({
      key: keyOf(row.bankId, row.id),
      bankId: row.bankId,
      question: prepareQuestion(row, config.shuffleOptions),
    }))
    index.value = 0
    answers.value = {}
    flags.value = []
    questionStartedAt.value = now
    const repo = await getRepo()
    await repo.putSession(next)
    startTimer()
    void persist()
    return true
  }

  /** 按配置抽题并开始一次练习。 */
  async function start(config: PracticeConfig): Promise<boolean> {
    const pool = await collectPool(config)
    const picked = config.count > 0 ? pool.slice(0, config.count) : pool
    return begin(picked, config)
  }

  /** 用指定的题目开始练习（错题本里的「重做」）。 */
  async function startFromRows(rows: QuestionRow[], config: PracticeConfig): Promise<boolean> {
    const picked = config.count > 0 ? rows.slice(0, config.count) : rows
    return begin(picked, config)
  }

  /** 当前配置下能抽到多少题（首页的「当前可练 N 题」）。 */
  async function countPool(config: PracticeConfig): Promise<number> {
    return (await collectPool(config)).length
  }

  /** 把用户数据（收藏 / 星级 / 笔记）同步到会话里的题目快照。 */
  function patchItem(key: string, patch: Partial<Question>): void {
    const index = items.value.findIndex((item) => item.key === key)
    if (index < 0) return
    items.value[index] = { ...items.value[index], question: { ...items.value[index].question, ...patch } }
  }

  /** 提交当前题目的作答：即时判分、记录、写错题本。问答题传入 correct 表示自评结果。 */
  async function submit(userAnswer: string, correct?: boolean): Promise<void> {
    const item = current.value
    const active = session.value
    if (!item || !active || answers.value[item.key]) return
    stopTimer()
    const now = Date.now()
    const isCorrect = correct ?? judgeAnswer(item.question, userAnswer)
    const state: AnswerState = {
      userAnswer,
      correct: isCorrect,
      answeredAt: now,
      durationMs: Math.max(0, now - questionStartedAt.value),
      selfJudged: correct !== undefined,
    }
    answers.value = { ...answers.value, [item.key]: state }
    active.answered += 1
    if (isCorrect) active.correct += 1

    const repo = await getRepo()
    const record: PracticeRecord = {
      id: uid('rec'),
      sessionId: active.id,
      bankId: item.bankId,
      questionId: item.question.id,
      mode: active.mode,
      answeredAt: now,
      correct: isCorrect,
      userAnswer,
      durationMs: state.durationMs,
      knowledge: item.question.knowledge ?? [],
    }
    await repo.addRecords([record])
    await repo.putSession(active)
    void persist()

    const wrongbook = useWrongbookStore()
    const key = { bankId: item.bankId, questionId: item.question.id }
    if (isCorrect) await wrongbook.recordCorrect(key)
    else await wrongbook.recordWrong(key, userAnswer, { ...item.question, bankId: item.bankId, contentHash: '' })
    // 普通练习的对错也喂给记忆卡：答对往下一个复习点走，答错回到第一个点
    await useMemoryStore().recordAnswer(key, isCorrect)
  }

  function goTo(next: number): void {
    if (!items.value.length) return
    index.value = Math.min(items.value.length - 1, Math.max(0, next))
    questionStartedAt.value = Date.now()
    startTimer()
    void persist()
  }

  function next(): void {
    goTo(index.value + 1)
  }

  function prev(): void {
    goTo(index.value - 1)
  }

  function toggleFlag(key: string): void {
    flags.value = flags.value.includes(key) ? flags.value.filter((item) => item !== key) : [...flags.value, key]
    void persist()
  }

  async function finish(): Promise<void> {
    const active = session.value
    if (!active || active.finishedAt) return
    stopTimer()
    active.finishedAt = Date.now()
    const repo = await getRepo()
    await repo.putSession(active)
    await persist()
  }

  function reset(): void {
    stopTimer()
    session.value = null
    items.value = []
    index.value = 0
    answers.value = {}
    flags.value = []
    void persist()
  }

  return {
    session,
    items,
    index,
    answers,
    flags,
    timeLeft,
    current,
    currentAnswer,
    answeredCount,
    correctCount,
    finished,
    progress,
    start,
    startFromRows,
    countPool,
    restore,
    patchItem,
    submit,
    goTo,
    next,
    prev,
    toggleFlag,
    finish,
    reset,
    stopTimer,
  }
})
