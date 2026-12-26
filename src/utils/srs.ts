import type { WrongEntry } from '@/types/models'
import type { QuestionKey } from '@/repositories/types'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

/** 间隔重复的各级复习间隔。 */
export const REVIEW_INTERVALS = [10 * MINUTE, DAY, 2 * DAY, 4 * DAY, 7 * DAY, 15 * DAY, 30 * DAY]

/** 错误次数越多，能达到的阶段越低（间隔越短）：错 1 次可到最高阶段，错 4 次及以上只能停在 3 天。 */
export function maxLevelFor(wrongCount: number): number {
  return Math.max(0, Math.min(REVIEW_INTERVALS.length - 1, REVIEW_INTERVALS.length - 1 - (Math.max(1, wrongCount) - 1)))
}

/** 答错：错误次数 +1，回到第一级，10 分钟后复习。 */
export function reviewAfterWrong(existing: WrongEntry | undefined, key: QuestionKey, lastAnswer: string, now = Date.now()): WrongEntry {
  return {
    bankId: key.bankId,
    questionId: key.questionId,
    wrongCount: (existing?.wrongCount ?? 0) + 1,
    lastWrongAt: now,
    lastAnswer,
    correctStreak: 0,
    reviewLevel: 0,
    nextReviewAt: now + REVIEW_INTERVALS[0],
    resolved: false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
}

/** 答对（重做）：阶段 +1（受错误次数封顶），连续答对 3 次算已掌握。 */
export function reviewAfterCorrect(entry: WrongEntry, now = Date.now()): WrongEntry {
  const streak = entry.correctStreak + 1
  const level = Math.min(entry.reviewLevel + 1, maxLevelFor(entry.wrongCount))
  const resolved = streak >= 3
  return {
    ...entry,
    correctStreak: streak,
    reviewLevel: level,
    nextReviewAt: resolved ? 0 : now + REVIEW_INTERVALS[level],
    resolved,
    updatedAt: now,
  }
}

export function isDue(entry: WrongEntry, now = Date.now()): boolean {
  return !entry.resolved && entry.nextReviewAt <= now
}

export function formatNextReview(entry: WrongEntry, now = Date.now()): string {
  if (entry.resolved) return '已掌握'
  const diff = entry.nextReviewAt - now
  if (diff <= 0) return '待复习'
  if (diff < 60 * MINUTE) return `${Math.max(1, Math.round(diff / MINUTE))} 分钟后`
  if (diff < DAY) return `${Math.round(diff / (60 * MINUTE))} 小时后`
  return `${Math.round(diff / DAY)} 天后`
}
