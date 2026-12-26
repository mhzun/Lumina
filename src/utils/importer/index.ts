import type { ParsedBank } from './parsers'
import { parseBankText } from './parsers'
import { readZip } from './zip'

export * from './parsers'
export * from './stage'
export * from './zip'

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]

/** 读一个导入文件：zip（含题库文件 + assets 资源）或单个 json / md / csv。 */
export async function parseImportFile(file: File): Promise<ParsedBank & { errors: string[] }> {
  const buffer = await file.arrayBuffer()
  const head = new Uint8Array(buffer.slice(0, 4))
  const isZip = ZIP_MAGIC.every((b, i) => head[i] === b)

  if (isZip) {
    const parsed = (await readZip(buffer)) as ParsedBank & { errors: string[] }
    return parsed
  }

  const text = new TextDecoder('utf-8').decode(buffer)
  const parsed = parseBankText(file.name, text)
  return { questions: parsed.questions, name: parsed.name, subject: parsed.subject, description: parsed.description, assets: [], errors: parsed.errors }
}
