/**
 * 归一化与内容哈希：导入去重的核心。
 *
 * 归一化规则：NFKC → 小写 → 去掉全部空白 → 去掉标点（中英文）。
 * 哈希输入：题干 + 选项文本（排序，与顺序无关）+ 答案（单选/多选映射为选项文本，判断题映射为 true/false）。
 */

const PUNCT = /[\p{P}\p{S}]/gu
const SPACE = /\s+/g

export function normalizeText(input: unknown): string {
  if (input === null || input === undefined) return ''
  return String(input).normalize('NFKC').toLowerCase().replace(SPACE, '').replace(PUNCT, '')
}

const TRUE_WORDS = ['true', 't', 'yes', 'y', '对', '正确', '是', '√', '✓', '✔', '1']
const FALSE_WORDS = ['false', 'f', 'no', 'n', '错', '错误', '否', '×', '✗', '✘', '0']

/** 判断题答案归一化为 'true' / 'false'，无法识别时返回归一化原文。 */
export function normalizeJudge(answer: string): string {
  const raw = String(answer ?? '').trim().toLowerCase()
  const compact = raw.replace(SPACE, '')
  if (TRUE_WORDS.includes(raw) || TRUE_WORDS.includes(compact)) return 'true'
  if (FALSE_WORDS.includes(raw) || FALSE_WORDS.includes(compact)) return 'false'
  return normalizeText(answer)
}

/** 答案归一化：单选/多选按选项文本（与选项顺序无关），其余按文本。 */
export function normalizeAnswer(
  answer: string | string[] | undefined,
  options: { key: string; text: string }[] | undefined,
  type: string,
): string {
  const list = (Array.isArray(answer) ? answer : [answer ?? '']).map((a) => String(a).trim()).filter((a) => a !== '')
  if (type === 'judge') return list.map(normalizeJudge).sort().join('|')
  if (options && options.length && (type === 'single' || type === 'multiple')) {
    const byKey = new Map(options.map((o) => [o.key.trim().toUpperCase(), normalizeText(o.text)]))
    const texts = list.map((a) => byKey.get(a.toUpperCase()) ?? normalizeText(a))
    return texts.sort().join('|')
  }
  return list
    .map((a) =>
      a
        .split(/[;|；｜]/)
        .map(normalizeText)
        .filter(Boolean)
        .join('/'),
    )
    .sort()
    .join('|')
}

/** cyrb53：53 位哈希，速度快、纯同步，不依赖 crypto.subtle（Tauri 自定义协议下不一定可用）。 */
function cyrb53(str: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

/** 两个不同种子拼成 106 位指纹，十六进制串。 */
export function hashString(str: string): string {
  const a = cyrb53(str, 0).toString(16).padStart(14, '0')
  const b = cyrb53(str, 0x9e3779b9).toString(16).padStart(14, '0')
  return `${a}${b}`
}

export function contentHashOf(q: {
  stem: string
  options?: { key: string; text: string }[]
  answer: string | string[]
  type: string
}): string {
  const stem = normalizeText(q.stem)
  const options = (q.options ?? [])
    .map((o) => normalizeText(o.text))
    .filter(Boolean)
    .sort()
    .join('|')
  const answer = normalizeAnswer(q.answer, q.options, q.type)
  return hashString(`${q.type}#${stem}#${options}#${answer}`)
}

export function uid(prefix = ''): string {
  const rand = Math.random().toString(36).slice(2, 10)
  const time = Date.now().toString(36)
  return prefix ? `${prefix}_${time}${rand}` : `${time}${rand}`
}
