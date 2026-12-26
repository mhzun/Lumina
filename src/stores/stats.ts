import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getRepo } from '@/repositories'
import type { PracticeRecord } from '@/types/models'
import { dayKey } from '@/utils/format'

export interface TrendPoint {
  day: string
  label: string
  total: number
  correct: number
  accuracy: number
}

export interface KnowledgeStat {
  name: string
  total: number
  wrong: number
  errorRate: number
}

export interface DayStat {
  total: number
  correct: number
  wrong: number
  accuracy: number
}

const DAY = 86_400_000

/** 今天零点起 offset 天的零点。 */
function dayStart(offset: number): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime()
}

function summarize(records: PracticeRecord[]): DayStat {
  const correct = records.filter((record) => record.correct).length
  return { total: records.length, correct, wrong: records.length - correct, accuracy: records.length ? correct / records.length : 0 }
}

export const useStatsStore = defineStore('stats', () => {
  const records = ref<PracticeRecord[]>([])
  const ready = ref(false)

  async function load(): Promise<void> {
    const repo = await getRepo()
    records.value = await repo.listRecords()
    ready.value = true
  }

  const between = (from: number, to: number): PracticeRecord[] => records.value.filter((record) => record.answeredAt >= from && record.answeredAt < to)

  const today = computed(() => summarize(between(dayStart(0), dayStart(1))))
  const yesterday = computed(() => summarize(between(dayStart(-1), dayStart(0))))
  const beforeYesterday = computed(() => summarize(between(dayStart(-2), dayStart(-1))))

  const todayCount = computed(() => today.value.total)
  const totalCount = computed(() => records.value.length)
  const todayCorrect = computed(() => today.value.correct)
  const totalCorrect = computed(() => records.value.filter((record) => record.correct).length)
  const todayAccuracy = computed(() => today.value.accuracy)
  const totalAccuracy = computed(() => (totalCount.value ? totalCorrect.value / totalCount.value : 0))

  /** 连续练习天数：今天练过就从今天往前数，今天还没练就从昨天往前数。 */
  const streak = computed(() => {
    const days = new Set(records.value.map((record) => dayKey(record.answeredAt)))
    let offset = days.has(dayKey(dayStart(0))) ? 0 : -1
    let count = 0
    while (days.has(dayKey(dayStart(offset)))) {
      count++
      offset--
    }
    return count
  })

  /** 最近 14 天的每日题量与正确率。 */
  const trend = computed<TrendPoint[]>(() => {
    const buckets = new Map<string, { total: number; correct: number }>()
    for (const record of records.value) {
      const key = dayKey(record.answeredAt)
      const bucket = buckets.get(key) ?? { total: 0, correct: 0 }
      bucket.total += 1
      if (record.correct) bucket.correct += 1
      buckets.set(key, bucket)
    }
    const points: TrendPoint[] = []
    const now = new Date()
    for (let offset = 13; offset >= 0; offset--) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
      const key = dayKey(date.getTime())
      const bucket = buckets.get(key) ?? { total: 0, correct: 0 }
      points.push({
        day: key,
        label: `${date.getMonth() + 1}/${date.getDate()}`,
        total: bucket.total,
        correct: bucket.correct,
        accuracy: bucket.total ? bucket.correct / bucket.total : 0,
      })
    }
    return points
  })

  /** 薄弱知识点 Top N：按答错次数排序，答错次数相同看错误率。 */
  function weakKnowledge(topN: number): KnowledgeStat[] {
    const map = new Map<string, { total: number; wrong: number }>()
    for (const record of records.value) {
      for (const point of record.knowledge) {
        const bucket = map.get(point) ?? { total: 0, wrong: 0 }
        bucket.total += 1
        if (!record.correct) bucket.wrong += 1
        map.set(point, bucket)
      }
    }
    return [...map.entries()]
      .map(([name, bucket]) => ({ name, total: bucket.total, wrong: bucket.wrong, errorRate: bucket.wrong / bucket.total }))
      .filter((stat) => stat.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || b.errorRate - a.errorRate || b.total - a.total)
      .slice(0, Math.max(1, topN))
  }

  return {
    records,
    ready,
    today,
    yesterday,
    beforeYesterday,
    streak,
    todayCount,
    totalCount,
    todayCorrect,
    totalCorrect,
    todayAccuracy,
    totalAccuracy,
    trend,
    load,
    weakKnowledge,
    dayStart,
  }
})

export { DAY }
