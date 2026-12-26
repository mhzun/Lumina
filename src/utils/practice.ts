import type { Question, QuestionOption } from '@/types/models'
import { answerKeys } from '@/utils/aiPrompt'
import { judgeFill } from '@/utils/fill'

const LETTERS = 'ABCDEFGHIJKLMNOP'

function shuffle<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 打乱选项：按新顺序重新编 A/B/C…，并把答案里的 key 一起换过去。 */
export function prepareQuestion(question: Question, shuffleOptions: boolean): Question {
  const options = question.options
  if (!shuffleOptions || !options || options.length < 2 || question.type === 'judge') return { ...question }
  const permuted = shuffle(options)
  const keyMap = new Map<string, string>()
  const nextOptions: QuestionOption[] = permuted.map((option, i) => {
    const key = LETTERS[i] ?? String(i + 1)
    keyMap.set(option.key.toUpperCase(), key)
    return { key, text: option.text }
  })
  const answer = Array.isArray(question.answer)
    ? question.answer.map((k) => keyMap.get(String(k).toUpperCase()) ?? String(k))
    : (keyMap.get(String(question.answer).toUpperCase()) ?? question.answer)
  return { ...question, options: nextOptions, answer }
}

/** 判分：单选 / 判断按 key；多选按集合；填空按空的位置（没有占位符时整体比较）；问答由用户自评。 */
export function judgeAnswer(question: Question, userAnswer: string): boolean {
  const answer = userAnswer.trim()
  switch (question.type) {
    case 'single':
    case 'judge': {
      const want = answerKeys(question)[0] ?? ''
      return want.toUpperCase() === answer.toUpperCase()
    }
    case 'multiple': {
      const want = new Set(answerKeys(question).map((k) => k.toUpperCase()))
      const got = new Set(
        answer
          .split(/[,，;；、\s/]+/)
          .map((k) => k.trim().toUpperCase())
          .filter(Boolean),
      )
      return want.size === got.size && [...want].every((k) => got.has(k))
    }
    case 'fill':
      return judgeFill(question, answer)
    default:
      return false
  }
}

/** 把用户作答拼成便于展示 / 记录的字符串。 */
export function joinAnswer(keys: string[]): string {
  return keys.join(',')
}
