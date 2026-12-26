import type { Question } from '@/types/models'
import type { QuestionRow } from '@/repositories/types'
import { contentHashOf } from '@/utils/hash'
import type { ParsedBank } from './parsers'

export type StageStatus = 'new' | 'duplicate' | 'conflict'

export interface StagedItem {
  question: Question
  hash: string
  status: StageStatus
  /** 去重依据：id（主键相同且内容相同）/ hash（内容哈希相同）/ conflict（主键相同但内容不同） */
  reason: string
  existing?: QuestionRow
}

export interface StagedImport {
  fileName: string
  name?: string
  subject?: string
  description?: string
  items: StagedItem[]
  assets: ParsedBank['assets']
  added: number
  skipped: number
  conflicts: number
  errors: string[]
}

/**
 * 两级去重：
 * 1. 主键 id 相同 → 内容哈希相同则「重复跳过」，不同则「冲突」；
 * 2. id 不同但内容哈希（题干+选项+答案 归一化）相同 → 「重复跳过」。
 * 文件内部的重复同样计数。
 */
export function stageQuestions(parsed: ParsedBank, existing: QuestionRow[], fileName: string, errors: string[] = []): StagedImport {
  const byId = new Map<string, QuestionRow>()
  const byHash = new Map<string, QuestionRow>()
  for (const row of existing) {
    byId.set(row.id, row)
    byHash.set(row.contentHash, row)
  }

  const items: StagedItem[] = []
  let added = 0
  let skipped = 0
  let conflicts = 0

  for (const question of parsed.questions) {
    const hash = contentHashOf(question)
    const sameId = byId.get(question.id)
    if (sameId) {
      if (sameId.contentHash === hash) {
        items.push({ question, hash, status: 'duplicate', reason: `id 重复（${question.id}）`, existing: sameId })
        skipped++
      } else {
        items.push({ question, hash, status: 'conflict', reason: `id 冲突（${question.id}）：内容与已有题目不同`, existing: sameId })
        conflicts++
      }
      continue
    }
    const sameHash = byHash.get(hash)
    if (sameHash) {
      items.push({ question, hash, status: 'duplicate', reason: `内容重复（与 ${sameHash.id} 相同）`, existing: sameHash })
      skipped++
      continue
    }
    const row = { ...question, bankId: '', contentHash: hash } as QuestionRow
    byId.set(question.id, row)
    byHash.set(hash, row)
    items.push({ question, hash, status: 'new', reason: '' })
    added++
  }

  return {
    fileName,
    name: parsed.name,
    subject: parsed.subject,
    description: parsed.description,
    items,
    assets: parsed.assets,
    added,
    skipped,
    conflicts,
    errors,
  }
}

/** 覆盖冲突题时保留用户数据（收藏 / 星级 / 笔记），除非导入文件自带。 */
export function mergeForOverwrite(item: StagedItem): Question {
  const existing = item.existing
  if (!existing) return item.question
  return {
    ...item.question,
    favorite: item.question.favorite ?? existing.favorite,
    stars: item.question.stars || existing.stars || 0,
    note: item.question.note ?? existing.note,
  }
}
