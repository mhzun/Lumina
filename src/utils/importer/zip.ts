import JSZip from 'jszip'
import type { ParsedBank } from './parsers'
import { parseBankText } from './parsers'

// 只认明确的题库格式：压缩包里常带 README.txt 之类的说明文件，不能当成题目解析。
const QUESTION_EXT = /\.(json|md|markdown|csv)$/i
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
  ico: 'image/x-icon',
}

const cleanPath = (path: string): string => {
  let p = path.replace(/\\/g, '/').replace(/^\.\//, '')
  try {
    p = decodeURIComponent(p)
  } catch {
    // 保留原路径
  }
  return p.replace(/^\/+/, '')
}

/** 读 zip：找出题库文件（json / md / csv / txt）并收集图片资源（base64）。 */
export async function readZip(data: Blob | ArrayBuffer | Uint8Array): Promise<ParsedBank> {
  const zip = await JSZip.loadAsync(data)
  const questionFiles: { path: string; text: string }[] = []
  const assets: ParsedBank['assets'] = []

  const entries = Object.values(zip.files).filter((f) => !f.dir && !/^__MACOSX\//.test(f.name) && !/(^|\/)\.DS_Store$/.test(f.name))
  for (const entry of entries) {
    const path = cleanPath(entry.name)
    if (IMAGE_EXT.test(path)) {
      const ext = path.split('.').pop()?.toLowerCase() ?? ''
      const base64 = await entry.async('base64')
      assets.push({ path, mime: MIME[ext] ?? 'application/octet-stream', data: base64 })
    } else if (QUESTION_EXT.test(path)) {
      questionFiles.push({ path, text: await entry.async('string') })
    }
  }

  // 优先根目录、其次名字里带 question / bank / data 的文件
  questionFiles.sort((a, b) => {
    const score = (p: string) => (p.includes('/') ? 1 : 0) + (/question|bank|data|题库/i.test(p) ? -1 : 0)
    return score(a.path) - score(b.path) || a.path.localeCompare(b.path)
  })

  const result: ParsedBank = { questions: [], assets, errors: [] } as ParsedBank & { errors: string[] }
  const errors: string[] = []
  for (const file of questionFiles) {
    const parsed = parseBankText(file.path, file.text)
    result.questions.push(...parsed.questions)
    result.name = result.name ?? parsed.name
    result.subject = result.subject ?? parsed.subject
    result.description = result.description ?? parsed.description
    errors.push(...parsed.errors)
  }
  if (!questionFiles.length) errors.push('压缩包里没有找到题库文件（json / md / csv / txt）')
  ;(result as ParsedBank & { errors: string[] }).errors = errors
  return result
}
