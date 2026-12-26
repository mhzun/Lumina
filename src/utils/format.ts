import type { Question, QuestionType } from '@/types/models'

const pad = (n: number): string => String(n).padStart(2, '0')

export function startOfToday(now = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

export function dayKey(time: number): string {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDateTime(time: number): string {
  if (!time) return '—'
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatRelative(time: number, now = Date.now()): string {
  if (!time) return '—'
  const diff = now - time
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`
  return formatDateTime(time).slice(0, 10)
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} 秒`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes} 分 ${seconds} 秒`
}

export function percent(part: number, total: number): string {
  if (!total) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

/** 题型在界面上的中文名。 */
export const TYPE_TEXT: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  fill: '填空题',
  qa: '问答题',
}

export const DIFFICULTY_TEXT: Record<number, string> = { 1: '简单', 2: '中等', 3: '困难' }

/** 题干里纯文本的摘要（列表用）。 */
export function plainSummary(question: Question, max = 60): string {
  const text = question.stem.replace(/!\[[^\]]*\]\([^)]*\)/g, '[图]').replace(/\$\$?[^$]*\$\$?/g, '[公式]').replace(/[#*`>_~\-\[\]()]/g, ' ').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}
