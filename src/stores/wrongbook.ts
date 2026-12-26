import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { getRepo } from '@/repositories'
import type { QuestionKey, QuestionRow } from '@/repositories/types'
import type { WrongEntry } from '@/types/models'
import { isDue, reviewAfterCorrect, reviewAfterWrong } from '@/utils/srs'

export interface WrongFilter {
  bankId: string
  knowledge: string
  minWrong: number
  /** 0 = 不限；否则只留最近 N 天内答错的 */
  days: number
  showResolved: boolean
  dueOnly: boolean
}

export const keyOf = (bankId: string, questionId: string): string => `${bankId}::${questionId}`

export const useWrongbookStore = defineStore('wrongbook', () => {
  const entries = ref<WrongEntry[]>([])
  const questions = ref<Record<string, QuestionRow>>({})
  const ready = ref(false)
  const filter = reactive<WrongFilter>({ bankId: 'all', knowledge: 'all', minWrong: 0, days: 0, showResolved: true, dueOnly: false })

  async function load(): Promise<void> {
    const repo = await getRepo()
    const list = await repo.listWrong()
    const bankIds = [...new Set(list.map((entry) => entry.bankId))]
    const map: Record<string, QuestionRow> = {}
    for (const bankId of bankIds) {
      for (const row of await repo.listQuestions(bankId)) map[keyOf(bankId, row.id)] = row
    }
    entries.value = list
    questions.value = map
    ready.value = true
  }

  const due = computed(() => entries.value.filter((entry) => isDue(entry)))
  const dueCount = computed(() => due.value.length)

  /** 明天到复习时间的错题数（首页「明天的任务」）。 */
  const dueTomorrowCount = computed(() => {
    const now = new Date()
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).getTime()
    return entries.value.filter((entry) => !entry.resolved && entry.nextReviewAt >= from && entry.nextReviewAt < to).length
  })

  const knowledgeOptions = computed(() => {
    const set = new Set<string>()
    for (const entry of entries.value) {
      const question = questions.value[keyOf(entry.bankId, entry.questionId)]
      for (const point of question?.knowledge ?? []) set.add(point)
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  })

  const filtered = computed(() => {
    const now = Date.now()
    return entries.value.filter((entry) => {
      if (filter.bankId !== 'all' && entry.bankId !== filter.bankId) return false
      if (!filter.showResolved && entry.resolved) return false
      if (filter.dueOnly && !isDue(entry, now)) return false
      if (filter.minWrong > 0 && entry.wrongCount < filter.minWrong) return false
      if (filter.days > 0 && entry.lastWrongAt < now - filter.days * 86_400_000) return false
      if (filter.knowledge !== 'all') {
        const question = questions.value[keyOf(entry.bankId, entry.questionId)]
        if (!question?.knowledge?.includes(filter.knowledge)) return false
      }
      return true
    })
  })

  function find(key: QuestionKey): WrongEntry | undefined {
    return entries.value.find((entry) => entry.bankId === key.bankId && entry.questionId === key.questionId)
  }

  /** 答错：错误次数 +1，记录所选错误答案与最近错误时间，进入间隔重复。 */
  async function recordWrong(key: QuestionKey, lastAnswer: string, question?: QuestionRow): Promise<WrongEntry> {
    const repo = await getRepo()
    const next = reviewAfterWrong(find(key), key, lastAnswer)
    await repo.putWrong(next)
    const index = entries.value.findIndex((entry) => entry.bankId === key.bankId && entry.questionId === key.questionId)
    if (index >= 0) entries.value[index] = next
    else entries.value.unshift(next)
    // 新错题的题目正文不在内存表里，补上，否则错题本列表会把它过滤掉
    if (question && !questions.value[keyOf(key.bankId, key.questionId)]) {
      questions.value = { ...questions.value, [keyOf(key.bankId, key.questionId)]: question }
    }
    return next
  }

  /** 重做答对：阶段 +1，连续答对 3 次算已掌握。 */
  async function recordCorrect(key: QuestionKey): Promise<void> {
    const existing = find(key)
    if (!existing) return
    const repo = await getRepo()
    const next = reviewAfterCorrect(existing)
    await repo.putWrong(next)
    const index = entries.value.findIndex((entry) => entry.bankId === key.bankId && entry.questionId === key.questionId)
    if (index >= 0) entries.value[index] = next
  }

  async function remove(keys: QuestionKey[]): Promise<void> {
    if (!keys.length) return
    const repo = await getRepo()
    await repo.deleteWrong(keys)
    const drop = new Set(keys.map((key) => keyOf(key.bankId, key.questionId)))
    entries.value = entries.value.filter((entry) => !drop.has(keyOf(entry.bankId, entry.questionId)))
  }

  /** 导出当前筛选结果（题目正文 + 错误记录）。 */
  function exportJson(): Blob {
    const data = {
      exportedAt: Date.now(),
      count: filtered.value.length,
      entries: filtered.value.map((entry) => ({
        ...entry,
        question: questions.value[keyOf(entry.bankId, entry.questionId)] ?? null,
      })),
    }
    return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  }

  return {
    entries,
    questions,
    ready,
    filter,
    due,
    dueCount,
    dueTomorrowCount,
    knowledgeOptions,
    filtered,
    load,
    find,
    recordWrong,
    recordCorrect,
    remove,
    exportJson,
  }
})
