/**
 * 玻璃宿主在深浅色切换时的同步。
 *
 * 原库的玻璃层只在「重新量尺寸与颜色」时才会改写宿主上的 `data-glass-tone`（文字颜色跟着它走），
 * 主题切换不会让它重新量，于是切到浅色后文字会先保持白色（看不清），过一会儿才变黑。
 * 这里在主题切换的同一帧里把色调算好写回去，并通知引擎重画。
 */
import { surfaceColorOf } from '@/components/glass/engine'

let probe: CanvasRenderingContext2D | null | undefined

/** 任意 CSS 颜色 → 相对亮度（0–1）。 */
function luminanceOf(color: string): number {
  probe ??= document.createElement('canvas').getContext('2d')
  let css = color
  if (probe) {
    probe.fillStyle = '#000'
    probe.fillStyle = color
    css = probe.fillStyle
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(css)
  const rgb = hex ? [1, 3, 5].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : /^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css)?.slice(1, 4).map(Number)
  if (!rgb) return 1
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 透明玻璃的色调：亮底白玻璃（深色字），暗底黑玻璃（浅色字），与原库 GlassLayer 的判定一致。 */
function toneOf(el: HTMLElement): 'light' | 'dark' {
  const tint = getComputedStyle(el).getPropertyValue('--glass-tint').trim()
  return luminanceOf(tint || surfaceColorOf(el.parentElement)) > 0.5 ? 'light' : 'dark'
}

export function refreshGlassTone(): void {
  if (typeof document === 'undefined') return
  // 玻璃宿主：只有透明玻璃的宿主带色调（着色玻璃由调用方自己上色，不参与）。
  for (const el of document.querySelectorAll<HTMLElement>('[data-glass-host]')) {
    if (!('glassTone' in el.dataset)) continue
    el.dataset.glassTone = toneOf(el)
    // 原库公开的事件：让玻璃层在下一帧重新量尺寸与颜色。
    el.dispatchEvent(new Event('glass-measure'))
  }
  // 下拉 / 菜单的触发器：色调在重画时由引擎写，这里先同步写好；
  // 再用一对同帧的 enter / leave 让引擎重画（两个事件在同一帧里抵消，不会产生悬停膨胀）。
  for (const el of document.querySelectorAll<HTMLElement>('[data-glass-anchor]')) {
    el.dataset.glassTone = toneOf(el)
    el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    el.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-glass-popup]')) {
    el.dataset.glassTone = toneOf(el)
  }
}

/**
 * 让页面上所有玻璃重新量尺寸并把背后的页面重拍一遍。
 * 页面切换（缓存的页面重新挂载、切换动画结束）之后调用：玻璃层只在宿主移动或被告知变化时才更新，
 * 否则会留着上一页的画面，位置对不上，要鼠标移上去才恢复。
 */
export function refreshGlassLayout(): void {
  if (typeof document === 'undefined') return
  for (const el of document.querySelectorAll<HTMLElement>('[data-glass-host]')) {
    el.dispatchEvent(new Event('glass-measure'))
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-glass-anchor]')) {
    el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    el.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
  }
  // 引擎在「包含玻璃宿主的盒子滚动」时会把宿主的画面标成过期并重拍；body 包含全部宿主。
  document.body.dispatchEvent(new Event('scroll'))
}
