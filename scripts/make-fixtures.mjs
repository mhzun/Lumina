// 生成验收用的示例题库：fixtures/sample-100.zip（含 100 道新题 + 3 条重复 + 1 条冲突）与三种单文件格式的小样。
// 用法：npm run fixtures
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'fixtures')
mkdirSync(out, { recursive: true })

const KNOWLEDGE = ['数据结构', '计算机网络', '操作系统', '数据库', '编译原理', '计算机组成']
const SOURCES = ['《计算机基础》第二章', '《计算机基础》第五章', '历年练习题', '课堂测验']

/** 画一张纯色 + 对角条纹的小 PNG（不依赖任何图片库）。 */
function makePng(size, [r, g, b]) {
  const chunk = (type, data) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([length, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const stripe = (x + y) % 16 < 8
      const p = row + 1 + x * 3
      raw[p] = stripe ? r : 255
      raw[p + 1] = stripe ? g : 255
      raw[p + 2] = stripe ? b : 255
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const pad = (n) => String(n).padStart(3, '0')

function makeQuestion(n) {
  const id = `q${pad(n)}`
  const type = ['single', 'multiple', 'judge', 'fill', 'qa'][n % 5]
  const knowledge = [KNOWLEDGE[n % KNOWLEDGE.length], KNOWLEDGE[(n + 2) % KNOWLEDGE.length]]
  const difficulty = ((n % 3) + 1)
  const source = SOURCES[n % SOURCES.length]
  const base = {
    id,
    type,
    knowledge,
    difficulty,
    source,
  }

  if (type === 'single') {
    return {
      ...base,
      stem: `第 ${n} 题：在下列关于${knowledge[0]}的叙述中，正确的是哪一项？`,
      options: [
        { key: 'A', text: `${knowledge[0]}的复杂度为 O(n log n)` },
        { key: 'B', text: `${knowledge[0]}的复杂度为 O(n²)` },
        { key: 'C', text: `${knowledge[0]}与${knowledge[1]}没有任何关系` },
        { key: 'D', text: `以上都不对` },
      ],
      answer: ['A', 'B', 'C', 'D'][n % 4],
      explanation: n % 7 === 3 ? undefined : `**解析**：本题考察${knowledge[0]}的基本性质。当 $n \\to \\infty$ 时，$O(n \\log n)$ 的增长速度低于 $O(n^2)$。`,
    }
  }
  if (type === 'multiple') {
    return {
      ...base,
      stem: `第 ${n} 题：关于${knowledge[0]}与${knowledge[1]}，下列说法正确的有（多选）`,
      options: [
        { key: 'A', text: `两者都属于${knowledge[0]}的研究范畴` },
        { key: 'B', text: `两者的实现都依赖${knowledge[1]}` },
        { key: 'C', text: `两者的复杂度都可以达到 O(1)` },
        { key: 'D', text: `两者互斥，不能同时使用` },
      ],
      answer: ['A', 'B'],
      explanation: n % 6 === 0 ? undefined : `解析：A、B 正确；C 错误；D 错误。`,
    }
  }
  if (type === 'judge') {
    return {
      ...base,
      stem: `第 ${n} 题：${knowledge[0]}一定比${knowledge[1]}更快。`,
      answer: n % 2 === 0 ? 'true' : 'false',
      explanation: `解析：速度取决于具体场景，不能一概而论。`,
    }
  }
  if (type === 'fill') {
    // 三种形态轮换：连续下划线占位符 / {{n}} 编号占位符 / 没有占位符（单个输入框）
    const form = ((n - 3) / 5) % 3
    const blanks = form === 0 ? '______ 和 ______' : form === 1 ? '{{1}} 和 {{2}}' : '（请直接写出两种基本操作）'
    return {
      ...base,
      stem: `第 ${n} 题：${knowledge[0]}中常用的两种基本操作是 ${blanks}。`,
      answer: ['插入;删除', '查找;排序'][n % 2],
      explanation: `解析：常见的基本操作包括插入、删除、查找等。`,
    }
  }
  return {
    ...base,
    stem: `第 ${n} 题：简述${knowledge[0]}与${knowledge[1]}的区别与联系。`,
    answer: `${knowledge[0]}关注数据的组织方式，${knowledge[1]}关注数据的处理过程，二者相互配合。`,
    explanation: n % 4 === 0 ? undefined : `解析：从定义、目标、典型场景三个方面作答即可。`,
  }
}

const questions = Array.from({ length: 100 }, (_, i) => makeQuestion(i + 1))

// 第 5、8 题带图片：第 5 题把图片写进题干，第 8 题只写在 assets 字段里
questions[4].stem += '\n\n![示意图](assets/fig1.png)'
questions[7].assets = ['assets/fig2.png']

// —— 用来验证去重的 4 条 ——
const duplicates = [
  // 1) id 重复、内容相同
  JSON.parse(JSON.stringify(questions[0])),
  // 2) id 重复、内容相同
  JSON.parse(JSON.stringify(questions[9])),
  // 3) id 不同、内容相同（只差空白与标点，考验归一化哈希）
  {
    ...JSON.parse(JSON.stringify(questions[10])),
    id: 'q101',
    stem: questions[10].stem.replace('：', '： ') + '。',
    options: questions[10].options?.map((option) => ({ key: option.key, text: `${option.text}，` })),
  },
  // 4) id 相同、内容不同 → 冲突
  {
    ...JSON.parse(JSON.stringify(questions[1])),
    stem: `${questions[1].stem}（这条与原来的第 2 题内容不同，用来验证冲突）`,
  },
]

const all = [...questions, ...duplicates]
const expected = { added: 100, skipped: 3, conflicts: 1, assets: 2, total: all.length }

const zip = new JSZip()
zip.file('bank.json', JSON.stringify({ name: '计算机基础示例题库', subject: '计算机', description: '验收用示例：100 道新题 + 3 条重复 + 1 条冲突', questions: all }, null, 2))
zip.file('assets/fig1.png', makePng(96, [51, 145, 255]))
zip.file('assets/fig2.png', makePng(96, [22, 163, 74]))
zip.file('README.txt', 'Lumina 示例题库：bank.json 为题目，assets/ 为图片资源。')
const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
writeFileSync(resolve(out, 'sample-100.zip'), buffer)

// 单文件格式小样（各 10 题）
const ten = questions.slice(0, 10)
writeFileSync(resolve(out, 'sample-10.json'), JSON.stringify(ten, null, 2))

const csvRows = [['id', 'type', 'stem', 'optionA', 'optionB', 'optionC', 'optionD', 'answer', 'explanation', 'knowledge', 'difficulty']]
for (const q of ten) {
  const options = q.options ?? []
  const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
  csvRows.push([
    q.id,
    q.type,
    q.stem,
    options[0]?.text ?? '',
    options[1]?.text ?? '',
    options[2]?.text ?? '',
    options[3]?.text ?? '',
    Array.isArray(q.answer) ? q.answer.join(';') : q.answer,
    q.explanation ?? '',
    (q.knowledge ?? []).join('|'),
    String(q.difficulty ?? ''),
  ])
}
writeFileSync(resolve(out, 'sample-10.csv'), `\uFEFF${csvRows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n')}`)

const md = ['# 计算机基础（Markdown 小样）', '']
ten.forEach((q, i) => {
  md.push(`## ${i + 1}. ${q.stem}`)
  for (const option of q.options ?? []) md.push(`- ${option.key}. ${option.text}`)
  md.push(`答案：${Array.isArray(q.answer) ? q.answer.join(',') : q.answer}`)
  if (q.explanation) md.push(`解析：${q.explanation}`)
  if (q.knowledge?.length) md.push(`知识点：${q.knowledge.join(',')}`)
  md.push(`难度：${q.difficulty}`)
  md.push('')
})
writeFileSync(resolve(out, 'sample-10.md'), md.join('\n'))

writeFileSync(resolve(out, 'expected.json'), JSON.stringify(expected, null, 2))
writeFileSync(resolve(out, 'wallpaper.png'), makePng(320, [255, 138, 76]))
console.log(`fixtures written to ${out}`)
console.log(JSON.stringify(expected))
