import type { Question, QuestionOption, QuestionType } from '@/types/models'
import { parseFillStem } from '@/utils/fill'
import { contentHashOf, hashString, normalizeJudge } from '@/utils/hash'

/** 解析出来、尚未入库的题库。 */
export interface ParsedBank {
  name?: string
  subject?: string
  description?: string
  questions: Question[]
  assets: { path: string; mime: string; data: string }[]
}

export interface ParseResult {
  questions: Question[]
  name?: string
  subject?: string
  description?: string
  errors: string[]
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: 'single',
  choice: 'single',
  radio: 'single',
  单选: 'single',
  单选题: 'single',
  multiple: 'multiple',
  multi: 'multiple',
  checkbox: 'multiple',
  多选: 'multiple',
  多选题: 'multiple',
  judge: 'judge',
  boolean: 'judge',
  truefalse: 'judge',
  'true/false': 'judge',
  判断: 'judge',
  判断题: 'judge',
  是非: 'judge',
  fill: 'fill',
  blank: 'fill',
  填空: 'fill',
  填空题: 'fill',
  qa: 'qa',
  essay: 'qa',
  shortanswer: 'qa',
  问答: 'qa',
  问答题: 'qa',
  简答: 'qa',
  简答题: 'qa',
}

const JUDGE_OPTIONS: QuestionOption[] = [
  { key: 'T', text: '正确' },
  { key: 'F', text: '错误' },
]

const pick = (raw: Record<string, unknown>, keys: string[]): unknown => {
  for (const key of keys) {
    if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') return raw[key]
  }
  return undefined
}

function parseType(raw: unknown): QuestionType | undefined {
  if (raw === undefined || raw === null) return undefined
  const key = String(raw).trim().toLowerCase().replace(/[\s_-]/g, '')
  return TYPE_ALIASES[key] ?? TYPE_ALIASES[String(raw).trim()]
}

function parseOptions(raw: unknown): QuestionOption[] | undefined {
  if (raw === undefined || raw === null) return undefined
  if (Array.isArray(raw)) {
    const list = raw
      .map((item, i): QuestionOption | null => {
        if (typeof item === 'string') return { key: String.fromCharCode(65 + i), text: item }
        if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>
          const text = pick(o, ['text', 'content', 'label', 'value', 'option'])
          const key = pick(o, ['key', 'id', 'letter', 'code']) ?? String.fromCharCode(65 + i)
          if (text === undefined) return null
          return { key: String(key).trim().toUpperCase(), text: String(text) }
        }
        return null
      })
      .filter((o): o is QuestionOption => o !== null)
    return list.length ? list : undefined
  }
  if (typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => ({ key: k.trim().toUpperCase(), text: String(v) }))
    return entries.length ? entries : undefined
  }
  return undefined
}

function splitList(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined
  const list = (Array.isArray(raw) ? raw : String(raw).split(/[,，;；、|\n]/))
    .map((v) => String(v).trim())
    .filter(Boolean)
  return list.length ? list : undefined
}

function parseDifficulty(raw: unknown): 1 | 2 | 3 | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined
  const n = Number(raw)
  if (n >= 1 && n <= 3) return Math.round(n) as 1 | 2 | 3
  const text = String(raw).trim()
  if (/易|简单|easy|low/i.test(text)) return 1
  if (/难|困难|hard|high/i.test(text)) return 3
  if (/中|中等|medium|normal/i.test(text)) return 2
  return undefined
}

/** 找出选项里表示「正确 / 错误」的 key。 */
function judgeKeyOf(options: QuestionOption[], want: boolean): string | undefined {
  const words = want ? ['正确', '对', 'true', 'yes', '√', '✓', '✔', '是'] : ['错误', '错', 'false', 'no', '×', '✗', '✘', '否']
  const found = options.find((o) => words.some((w) => o.text.trim().toLowerCase() === w))
  return found?.key
}

function parseAnswer(raw: unknown, options: QuestionOption[] | undefined, type: QuestionType): string | string[] {
  const keys = new Set((options ?? []).map((o) => o.key.toUpperCase()))

  if (type === 'judge') {
    const value = Array.isArray(raw) ? raw[0] : raw
    const canonical = normalizeJudge(String(value ?? ''))
    const want = canonical === 'true'
    if (keys.size) return judgeKeyOf(options!, want) ?? String(value ?? '').trim().toUpperCase()
    return want ? 'T' : 'F'
  }

  if (type === 'single' || type === 'multiple') {
    const values = (Array.isArray(raw) ? raw : [raw])
      .flatMap((v) => String(v ?? '').split(/[,，;；、|\s/]+/))
      .map((v) => v.trim().toUpperCase())
      .filter(Boolean)
    const resolved = values.map((v) => {
      if (keys.has(v)) return v
      // 数字答案按 1 起的位置换算成选项 key
      if (/^\d+$/.test(v) && options && options[Number(v) - 1]) return options[Number(v) - 1].key.toUpperCase()
      return v
    })
    const unique = [...new Set(resolved)]
    return type === 'single' ? (unique[0] ?? '') : unique
  }

  // 填空 / 问答：保留原样，多解用 ; 或 | 分隔
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean)
  return String(raw ?? '').trim()
}

function inferType(raw: Record<string, unknown>, options: QuestionOption[] | undefined, answer: unknown): QuestionType {
  const explicit = parseType(pick(raw, ['type', 'questionType', 'qtype', '类型', '题型']))
  if (explicit) return explicit
  if (options?.length === 2 && judgeKeyOf(options, true) && judgeKeyOf(options, false)) return 'judge'
  if (options?.length) {
    const list = Array.isArray(answer) ? answer : String(answer ?? '').split(/[,，;；、|\s/]+/).filter(Boolean)
    return list.length > 1 ? 'multiple' : 'single'
  }
  const text = Array.isArray(answer) ? answer.join(';') : String(answer ?? '')
  // 没有选项、答案是「正确 / 错误 / 对 / 错 / true / false」且题干里没有占位符：判断题
  const stemText = String(pick(raw, ['stem', 'question', 'title', 'content', 'text', '题干', '题目', '内容']) ?? '')
  if (/^(true|false|t|f|yes|no|y|n|对|错|正确|错误|是|否|√|×|✓|✗)$/i.test(text.trim()) && !parseFillStem(stemText)) return 'judge'
  return text.length > 0 && text.length <= 40 && !/[。？?]/.test(text) ? 'fill' : 'qa'
}

/** 把一条外部记录整理成 Question；无法整理时返回 null 并给出原因。 */
export function normalizeQuestion(raw: unknown, index: number): { question: Question | null; error?: string } {
  if (!raw || typeof raw !== 'object') return { question: null, error: `第 ${index + 1} 条不是对象` }
  const r = raw as Record<string, unknown>
  const stem = pick(r, ['stem', 'question', 'title', 'content', 'text', '题干', '题目', '内容'])
  if (stem === undefined || String(stem).trim() === '') return { question: null, error: `第 ${index + 1} 条缺少题干` }

  const options = parseOptions(pick(r, ['options', 'choices', 'opts', '选项']))
  const rawAnswer = pick(r, ['answer', 'correct', 'ans', 'rightAnswer', '答案', '参考答案'])
  const type = inferType(r, options, rawAnswer)
  const finalOptions = type === 'judge' && !options ? JUDGE_OPTIONS : options
  const answer = parseAnswer(rawAnswer, finalOptions, type)

  if (type !== 'qa' && (Array.isArray(answer) ? answer.length === 0 : answer === '')) {
    return { question: null, error: `第 ${index + 1} 条缺少答案` }
  }
  if ((type === 'single' || type === 'multiple') && finalOptions) {
    const keys = new Set(finalOptions.map((o) => o.key.toUpperCase()))
    const list = Array.isArray(answer) ? answer : [answer]
    if (list.some((k) => !keys.has(String(k).toUpperCase()))) {
      return { question: null, error: `第 ${index + 1} 条的答案不在选项中` }
    }
  }

  const hash = contentHashOf({ stem: String(stem), options: finalOptions, answer, type })
  const rawId = pick(r, ['id', 'questionId', 'qid', 'no', 'number', '编号', '序号'])
  const id = rawId !== undefined ? String(rawId).trim() : `h_${hash.slice(0, 14)}`

  const stars = Number(pick(r, ['stars', 'star', '星级']) ?? 0)
  const question: Question = {
    id,
    type,
    stem: String(stem),
    options: finalOptions,
    answer,
    explanation: (() => {
      const v = pick(r, ['explanation', 'analysis', 'explain', 'parse', '解析', '答案解析'])
      return v === undefined ? undefined : String(v)
    })(),
    knowledge: splitList(pick(r, ['knowledge', 'knowledgePoints', 'points', 'tags', '知识点', '标签'])),
    difficulty: parseDifficulty(pick(r, ['difficulty', 'level', '难度'])),
    source: (() => {
      const v = pick(r, ['source', 'from', '来源'])
      return v === undefined ? undefined : String(v)
    })(),
    note: (() => {
      const v = pick(r, ['note', 'notes', '笔记'])
      return v === undefined ? undefined : String(v)
    })(),
    assets: splitList(pick(r, ['assets', 'images', 'files', '图片', '资源'])),
    favorite: (() => {
      const v = pick(r, ['favorite', 'favourite', 'starred', '收藏'])
      return v === undefined ? undefined : v === true || v === 1 || v === '1' || v === 'true'
    })(),
    stars: stars >= 1 && stars <= 3 ? (Math.round(stars) as 1 | 2 | 3) : 0,
    exam: (() => {
      const v = pick(r, ['exam', '考试'])
      return v && typeof v === 'object' ? (v as Question['exam']) : undefined
    })(),
  }
  return { question }
}

function collect(list: unknown[], errors: string[]): Question[] {
  const out: Question[] = []
  list.forEach((raw, i) => {
    const { question, error } = normalizeQuestion(raw, i)
    if (question) out.push(question)
    else if (error) errors.push(error)
  })
  return out
}

export function parseJson(text: string): ParseResult {
  const errors: string[] = []
  const data = JSON.parse(text) as unknown
  if (Array.isArray(data)) return { questions: collect(data, errors), errors }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    const list = (obj.questions ?? obj.items ?? obj.data ?? obj.list) as unknown
    const meta = (obj.bank ?? obj.meta ?? obj) as Record<string, unknown>
    const name = pick(meta, ['name', 'title', '名称', '题库名'])
    const subject = pick(meta, ['subject', '学科'])
    const description = pick(meta, ['description', 'desc', '描述'])
    if (Array.isArray(list)) {
      return {
        questions: collect(list, errors),
        name: name === undefined ? undefined : String(name),
        subject: subject === undefined ? undefined : String(subject),
        description: description === undefined ? undefined : String(description),
        errors,
      }
    }
    if (obj.stem !== undefined || obj.question !== undefined) return { questions: collect([obj], errors), errors }
  }
  return { questions: [], errors: ['JSON 里没有找到题目数组（questions / data / 顶层数组）'] }
}

/** RFC 4180：支持引号包裹、引号内逗号与换行、CRLF。 */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const push = () => {
    row.push(field)
    field = ''
  }
  const endRow = () => {
    push()
    if (row.some((c) => c.trim() !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === ',') push()
    else if (ch === '\n') endRow()
    else if (ch === '\r') {
      if (text[i + 1] !== '\n') endRow()
    } else field += ch
  }
  if (field !== '' || row.length) endRow()
  return rows
}

const CSV_COLUMNS = {
  id: ['id', '编号', '序号', 'no', 'number'],
  type: ['type', '类型', '题型'],
  stem: ['stem', '题干', '题目', 'question', 'content'],
  answer: ['answer', '答案', '参考答案', 'correct'],
  explanation: ['explanation', '解析', '答案解析', 'analysis'],
  knowledge: ['knowledge', '知识点', 'tags', '标签'],
  difficulty: ['difficulty', '难度', 'level'],
  source: ['source', '来源'],
  note: ['note', '笔记', 'notes'],
  assets: ['assets', '图片', '资源', 'images'],
  favorite: ['favorite', '收藏'],
  stars: ['stars', '星级', 'star'],
}

function headerIndex(header: string[], names: string[]): number {
  const normalized = header.map((h) => h.trim().toLowerCase())
  for (const name of names) {
    const i = normalized.indexOf(name.toLowerCase())
    if (i >= 0) return i
  }
  return -1
}

export function parseCsv(text: string): ParseResult {
  const errors: string[] = []
  const rows = parseCsvRows(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) return { questions: [], errors: ['CSV 至少需要表头和一行数据'] }
  const header = rows[0]
  const col = Object.fromEntries(Object.entries(CSV_COLUMNS).map(([key, names]) => [key, headerIndex(header, names)])) as Record<keyof typeof CSV_COLUMNS, number>

  // 选项列：optionA / 选项A / A
  const optionCols: number[] = []
  header.forEach((h, i) => {
    const t = h.trim()
    if (/^(option|选项|opt)[_\s-]?[a-h]$/i.test(t) || /^[a-h]$/i.test(t)) optionCols.push(i)
  })

  const list: Record<string, unknown>[] = rows.slice(1).map((cells) => {
    const raw: Record<string, unknown> = {}
    for (const key of Object.keys(CSV_COLUMNS) as (keyof typeof CSV_COLUMNS)[]) {
      const i = col[key]
      if (i >= 0 && cells[i] !== undefined && cells[i].trim() !== '') raw[key] = cells[i]
    }
    const options = optionCols
      .filter((i) => (cells[i] ?? '').trim() !== '')
      .map((i) => ({ key: header[i].trim().replace(/^(option|选项|opt)[_\s-]?/i, '').toUpperCase() || String.fromCharCode(65 + optionCols.indexOf(i)), text: cells[i] }))
    if (options.length) raw.options = options
    return raw
  })
  return { questions: collect(list, errors), errors }
}

const MD_FIELD = /^\s*(?:[-*]\s*)?\**(答案|参考答案|解析|答案解析|知识点|难度|类型|题型|编号|id|来源|笔记|图片|资源)\**\s*[:：]\s*(.*)$/i
const MD_OPTION = /^\s*(?:[-*]\s*)?\**([A-Ha-h])\**\s*[.、)）:：]\s*(.+)$/
const MD_HEADING = /^\s*(#{2,6})\s+(.*)$/
const MD_TITLE = /^\s*#\s+(.*)$/

export function parseMarkdown(text: string): ParseResult {
  const errors: string[] = []
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  let name: string | undefined
  const blocks: string[][] = []
  let current: string[] = []
  for (const line of lines) {
    // 一级标题是题库名，不是题目
    const title = MD_TITLE.exec(line)
    if (title) {
      name = name ?? title[1].trim()
      continue
    }
    const heading = MD_HEADING.exec(line)
    if (heading) {
      if (current.length) blocks.push(current)
      current = [heading[2].replace(/^\s*\d+[.、)\s]*/, '').trim()]
      continue
    }
    if (/^\s*---+\s*$/.test(line)) {
      if (current.length) blocks.push(current)
      current = []
      continue
    }
    current.push(line)
  }
  if (current.length) blocks.push(current)

  const list: Record<string, unknown>[] = []
  for (const block of blocks) {
    const raw: Record<string, unknown> = {}
    const options: QuestionOption[] = []
    const stemParts: string[] = []
    let inField = false
    for (const line of block) {
      const option = MD_OPTION.exec(line)
      if (option && !/^\s*(?:[-*]\s*)?\**(?:答案|参考答案)\**/.test(line)) {
        options.push({ key: option[1].toUpperCase(), text: option[2].trim() })
        inField = false
        continue
      }
      const field = MD_FIELD.exec(line)
      if (field) {
        const key = field[1].toLowerCase()
        const value = field[2].trim()
        if (key === '答案' || key === '参考答案') raw.answer = value
        else if (key === '解析' || key === '答案解析') raw.explanation = value
        else if (key === '知识点') raw.knowledge = value
        else if (key === '难度') raw.difficulty = value
        else if (key === '类型' || key === '题型') raw.type = value
        else if (key === '编号' || key === 'id') raw.id = value
        else if (key === '来源') raw.source = value
        else if (key === '笔记') raw.note = value
        else if (key === '图片' || key === '资源') raw.assets = value
        inField = true
        continue
      }
      if (line.trim() === '') {
        inField = false
        continue
      }
      // 多行解析 / 笔记续行
      if (inField && raw.explanation !== undefined && !stemParts.length) raw.explanation = `${String(raw.explanation)}\n${line.trim()}`
      else stemParts.push(line.trim())
    }
    raw.stem = stemParts.join('\n').trim()
    if (options.length) raw.options = options
    if (raw.stem) list.push(raw)
  }
  return { questions: collect(list, errors), name, errors }
}

export function detectFormat(fileName: string, text: string): 'json' | 'csv' | 'markdown' {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'json') return 'json'
  if (ext === 'csv') return 'csv'
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  const head = text.replace(/^\uFEFF/, '').trimStart()
  if (head.startsWith('[') || head.startsWith('{')) return 'json'
  const firstLine = head.split('\n')[0] ?? ''
  if (firstLine.includes(',') && /stem|题干|answer|答案|option|选项/i.test(firstLine)) return 'csv'
  return 'markdown'
}

export function parseBankText(fileName: string, text: string): ParseResult {
  const format = detectFormat(fileName, text)
  try {
    if (format === 'json') return parseJson(text)
    if (format === 'csv') return parseCsv(text)
    return parseMarkdown(text)
  } catch (e) {
    return { questions: [], errors: [`${fileName} 解析失败：${(e as Error).message}`] }
  }
}

export { hashString }
