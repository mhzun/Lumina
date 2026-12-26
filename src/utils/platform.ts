/**
 * 平台差异都收在这里：Web / Windows / Android 共用同一份 src/，由本文件判定走哪条路。
 */

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/** 桌面 Tauri（Windows 等）：有系统窗口，可以自绘标题栏；安卓同样跑在 Tauri 里，但没有系统窗口。 */
export const isDesktop = (): boolean => isTauri() && !/android/i.test(navigator.userAgent)

/** 复制文本到剪贴板。桌面 / 安卓走 Tauri 插件，浏览器走 Clipboard API（失败则退回选区复制）。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (isTauri()) {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager')
      await writeText(text)
      return true
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 继续走兜底
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

/** 系统分享：只有 Web Share API 可用时才算「已分享」，否则调用方应退回复制。 */
export async function shareText(text: string): Promise<boolean> {
  const nav = navigator as Navigator & { share?: (data: { text: string; title?: string }) => Promise<void> }
  if (typeof nav.share !== 'function') return false
  try {
    await nav.share({ title: 'Lumina · 问 AI', text })
    return true
  } catch {
    return false
  }
}

/**
 * 保存文件：桌面 / 安卓用 Tauri 的保存对话框选路径，再交给 Rust 侧写盘；
 * 浏览器走下载。
 */
export async function saveFile(name: string, data: Blob): Promise<boolean> {
  try {
    if (isTauri()) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      const { invoke } = await import('@tauri-apps/api/core')
      const path = await save({ defaultPath: name })
      if (!path) return false
      await invoke('save_file', { path, data: Array.from(new Uint8Array(await data.arrayBuffer())) })
      return true
    }
    const url = URL.createObjectURL(data)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  } catch {
    return false
  }
}
