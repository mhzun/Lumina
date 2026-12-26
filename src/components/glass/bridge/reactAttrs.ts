/**
 * 把 Vue 的透传属性（class / style / on* 监听）转成 React props。
 * class → className；style 字符串转成对象；on* 监听函数原样传给 React（Vue 的 @click 编译结果就是 onClick）。
 */
export function toReactAttrs(attrs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') {
      out.className = value
    } else if (key === 'style') {
      out.style = typeof value === 'string' ? parseStyle(value) : value
    } else if (key === 'key' || key === 'ref') {
      continue
    } else {
      out[key] = value
    }
  }
  return out
}

function parseStyle(text: string): Record<string, string> {
  const style: Record<string, string> = {}
  for (const part of text.split(';')) {
    const index = part.indexOf(':')
    if (index < 0) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (name) style[name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value
  }
  return style
}
