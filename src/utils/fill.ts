/**
 * 填空题的两种形态：
 * 1. 题干里写了占位符（{{1}} / {{}} / 三条以上连续下划线）→ 逐空作答，按空的位置判分；
 * 2. 题干里没有占位符 → 原来的单个输入框，整体判分（多个答案用 ; 或 ； 分隔，与顺序无关）。
 */
import type { Question } from '@/types/models'
import { normalizeText } from '@/utils/hash'

/** 占位符：{{1}} / {{}} / 三条以上连续下划线（含全角）。 */
const PLACEHOLDER = /\{\{\s*(\d*)\s*\}\}|([_＿]{3,})/g
/** 空与空之间：英文或中文分号。 */
const BLANK_SEP = /[;；]/
/** 同一空的多种写法：竖线。 */
const ALT_SEP = /[|｜]/

export interface FillMark {
  start: number
  end: number
  /** 第几个空（从 0 起） */
  index: number
}

export interface FillStem {
  blanks: number
  marks: FillMark[]
}

/**
 * 找出题干里的占位符。都带编号且编号正好是 1…n 时按编号排（作者可以乱序写），
 * 否则按出现的先后排。没有占位符时返回 null。
 */
export function parseFillStem(stem: string): FillStem | null {
  const matches = [...stem.matchAll(PLACEHOLDER)]
  if (!matches.length) return null
  const numbers = matches.map((match) => (match[1] ? Number(match[1]) : 0))
  // 编号正好是 1…n（顺序或乱序）就按编号排，其余情况按出现的先后排
  const permutation = numbers.every((n) => n >= 1 && n <= matches.length) && new Set(numbers).size === matches.length
  const order = matches.map((_, i) => i)
  if (permutation) order.sort((a, b) => numbers[a] - numbers[b])
  const rank = new Map(order.map((original, index) => [original, index]))
  const marks = matches.map((match, i) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length, index: rank.get(i) ?? i }))
  return { blanks: marks.length, marks }
}

/** 把题干里的占位符换成标记（渲染成 HTML 后再换成输入框）。 */
export function tokenizeFillStem(stem: string, marks: FillMark[]): string {
  return marks.reduceRight((text, mark) => `${text.slice(0, mark.start)}@@LUMINA_FILL_${mark.index}@@${text.slice(mark.end)}`, stem)
}

/** 参考答案按空拆开；每一空可以有多种写法。 */
export function fillAnswerParts(answer: string | string[]): string[][] {
  const parts: string[][] = []
  for (const item of (Array.isArray(answer) ? answer : [answer]).map((value) => String(value ?? ''))) {
    for (const piece of item.split(BLANK_SEP)) {
      const alternatives = piece
        .split(ALT_SEP)
        .map((value) => value.trim())
        .filter(Boolean)
      if (alternatives.length) parts.push(alternatives)
    }
  }
  return parts
}

/** 逐空判分：返回每一空是否正确（没填的算错）。空数与答案数对不上时返回 null，交给整体比较。 */
export function fillBlankStates(question: Question, userAnswer: string): boolean[] | null {
  const parsed = parseFillStem(question.stem)
  if (!parsed) return null
  const want = fillAnswerParts(question.answer)
  if (want.length !== parsed.blanks) return null
  const got = userAnswer.split(BLANK_SEP).map((value) => value.trim())
  return want.map((alternatives, index) => got[index] !== undefined && got[index] !== '' && alternatives.some((alt) => normalizeText(alt) === normalizeText(got[index])))
}

/**
 * 没有占位符的填空题：整段作答。按 ; / ； 拆成若干答案，与顺序无关；
 * 每一项可以用 | / ｜ 写多种写法。数量对不上或有一项对不上就算错。
 */
function judgeFillAsSet(question: Question, userAnswer: string): boolean {
  const want = fillAnswerParts(question.answer)
  const got = userAnswer
    .split(BLANK_SEP)
    .map((value) => normalizeText(value))
    .filter(Boolean)
  if (!want.length || want.length !== got.length) return false
  const left = [...got]
  return want.every((alternatives) => {
    const index = left.findIndex((value) => alternatives.some((alt) => normalizeText(alt) === value))
    if (index < 0) return false
    left.splice(index, 1)
    return true
  })
}

export function judgeFill(question: Question, userAnswer: string): boolean {
  const states = fillBlankStates(question, userAnswer)
  if (states) return states.every(Boolean)
  return judgeFillAsSet(question, userAnswer)
}
