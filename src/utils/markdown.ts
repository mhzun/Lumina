import { Marked } from 'marked'
import katex from 'katex'

export interface MarkdownOptions {
  /** 行内渲染（选项、标签），不包 <p> */
  inline?: boolean
  /** 把题库里的相对图片路径换成可显示的地址 */
  resolveAsset?: (path: string) => string | undefined
}

const SAFE_URL = /^(https?:|data:image\/|blob:|\/|\.\/|\.\.\/)/i

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function safeUrl(url: string | null | undefined): string {
  const value = (url ?? '').trim()
  if (!value) return ''
  if (SAFE_URL.test(value)) return value
  // 相对路径（题库 assets）一律放行
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? '' : value
}

/**
 * 渲染 Markdown + 简单 LaTeX（$…$ 行内、$$…$$ 块）。
 * - 先把公式抽成占位符，避免 Markdown 吃掉下划线 / 星号；
 * - 原始 HTML 一律转义（题库是外部文件，不允许注入）；
 * - 图片走 resolveAsset，失败则保留原地址。
 */
export function renderMarkdown(source: string | undefined | null, options: MarkdownOptions = {}): string {
  const text = (source ?? '').toString()
  if (!text.trim()) return ''

  const math: { tex: string; display: boolean }[] = []
  const withPlaceholders = text.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_match, display: string | undefined, inline: string | undefined) => {
    math.push({ tex: (display ?? inline ?? '').trim(), display: display !== undefined })
    return `@@LUMINA_MATH_${math.length - 1}@@`
  })

  const escaped = withPlaceholders.replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const marked = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      html: () => '',
      link({ href, text }) {
        const url = safeUrl(href)
        if (!url) return text
        return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer noopener">${text}</a>`
      },
      image({ href, title, text }) {
        const raw = (href ?? '').trim()
        const resolved = options.resolveAsset?.(raw) ?? raw
        const url = safeUrl(resolved)
        const alt = escapeHtml(text ?? '')
        if (!url) return alt
        return `<img src="${escapeHtml(url)}" alt="${alt}"${title ? ` title="${escapeHtml(title)}"` : ''} loading="lazy" />`
      },
    },
  })

  const rendered = options.inline ? marked.parseInline(escaped) : marked.parse(escaped)
  const html = typeof rendered === 'string' ? rendered : ''

  return html.replace(/@@LUMINA_MATH_(\d+)@@/g, (_match, index: string) => {
    const item = math[Number(index)]
    if (!item) return ''
    try {
      return katex.renderToString(item.tex, { displayMode: item.display, throwOnError: false, output: 'html' })
    } catch {
      return escapeHtml(item.tex)
    }
  })
}
