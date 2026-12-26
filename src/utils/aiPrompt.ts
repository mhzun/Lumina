import type { Question, QuestionOption, QuestionType } from '@/types/models'

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: '单选',
  multiple: '多选',
  judge: '判断',
  fill: '填空',
  qa: '问答',
}

export const TYPE_NAME: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  fill: '填空题',
  qa: '问答题',
}

const TRUE_WORDS = /^(正确|对|true|yes|√|✓|✔|是)$/i

/** 选项在界面与提示词里的标签：判断题用 √ / ×，其余用 A/B/C/D。 */
export function optionLabel(type: QuestionType, option: QuestionOption, options: QuestionOption[] | undefined): string {
  if (type !== 'judge') return option.key
  const index = options?.indexOf(option) ?? -1
  const hasTrue = (options ?? []).some((o) => TRUE_WORDS.test(o.text.trim()))
  if (hasTrue) return TRUE_WORDS.test(option.text.trim()) ? '√' : '×'
  return index === 0 ? '√' : '×'
}

export function formatOptions(question: Question): string {
  const options = question.options ?? []
  if (!options.length) return ''
  return options.map((o) => `${optionLabel(question.type, o, options)}. ${o.text}`).join('\n')
}

export function answerKeys(question: Question): string[] {
  return (Array.isArray(question.answer) ? question.answer : [question.answer]).map((a) => String(a).trim()).filter(Boolean)
}

export function formatAnswer(question: Question): string {
  const keys = answerKeys(question)
  if (!keys.length) return ''
  if (question.type === 'judge' && question.options?.length) {
    return keys
      .map((key) => {
        const option = question.options?.find((o) => o.key.toUpperCase() === key.toUpperCase())
        return option ? `${optionLabel('judge', option, question.options)} ${option.text}` : key
      })
      .join('；')
  }
  if ((question.type === 'single' || question.type === 'multiple') && question.options?.length) {
    return keys
      .map((key) => {
        const option = question.options?.find((o) => o.key.toUpperCase() === key.toUpperCase())
        return option ? `${option.key}. ${option.text}` : key
      })
      .join('；')
  }
  if (question.type === 'fill') return keys.flatMap((key) => key.split(/[;；]/)).map((key) => key.trim()).filter(Boolean).join('；')
  return keys.join('；')
}

/**
 * 用户的作答在界面与提示词里的写法：选择题按选项标签（判断题是 √ / ×，不是 T / F），
 * 填空题把各空用中文分号连起来，其余原样。
 */
export function formatUserAnswer(question: Question, raw: string | undefined): string {
  const value = (raw ?? '').trim()
  if (!value) return ''
  if (question.type === 'single' || question.type === 'multiple' || question.type === 'judge') {
    const options = question.options ?? []
    const labels = value
      .split(/[,，;；、\s/]+/)
      .map((key) => key.trim())
      .filter(Boolean)
      .map((key) => {
        const option = options.find((o) => o.key.toUpperCase() === key.toUpperCase())
        return option ? optionLabel(question.type, option, options) : key
      })
    return labels.join('、')
  }
  if (question.type === 'fill') return value.split(/\s*[;；]\s*/).join('；')
  return value
}

/**
 * 「问 AI 要解析」提示词模板。四个要点固定在第一行：
 * 1)正确答案及理由 2)逐项分析对错 3)关联核心知识点 4)一个易混淆点提醒
 * 选项与参考答案没有时整行省略。
 */
export function buildAiPrompt(params: { question: Question; userAnswer?: string; subject?: string }): string {
  const { question } = params
  const subject = params.subject?.trim() || '通用学科'
  const lines = [
    `你是一位资深${subject}老师。请针对下面这道${TYPE_NAME[question.type]}题给出：1)正确答案及理由 2)逐项分析对错 3)关联核心知识点 4)一个易混淆点提醒。`,
    `【题干】${question.stem}`,
  ]
  const options = formatOptions(question)
  if (options) lines.push(`【选项】${options}`)
  lines.push(`【我的作答】${formatUserAnswer(question, params.userAnswer) || '未作答'}`)
  const answer = formatAnswer(question)
  if (answer) lines.push(`【参考答案】${answer}`)
  lines.push('请用中文分点回答，控制在300字内。')
  return lines.join('\n')
}
