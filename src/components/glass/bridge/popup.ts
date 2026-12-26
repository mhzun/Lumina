import { nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'

export type PopupAlign = 'start' | 'center' | 'end'

/**
 * 降级下拉 / 菜单的定位与开关：弹层 Teleport 到 body，用 fixed 坐标贴在触发器下面（放不下就翻到上面）。
 * 页面滚动或尺寸变化时直接收起，不跟着重新定位。
 *
 * `popup` 由调用方自己声明（模板里的 ref="popup"），这里只负责读它的位置与判断点击是否落在弹层内。
 */
export function useAnchoredPopup(popup: Ref<HTMLElement | undefined>, align: PopupAlign = 'start', matchWidth = false) {
  const open = ref(false)
  const trigger = ref<HTMLElement>()
  const style = ref<Record<string, string>>({})

  function place(): void {
    const el = trigger.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    const gap = 12
    const margin = 8
    const below = window.innerHeight - rect.bottom - gap - margin
    const above = rect.top - gap - margin
    const flip = below < 200 && above > below
    const next: Record<string, string> = {
      maxHeight: `${Math.max(96, Math.min(288, flip ? above : below))}px`,
    }
    if (matchWidth) next.width = `${rect.width}px`
    else next.minWidth = `${Math.max(rect.width, 176)}px`
    if (align === 'end') next.right = `${Math.max(margin, window.innerWidth - rect.right)}px`
    else if (align === 'center') {
      next.left = `${rect.left + rect.width / 2}px`
      next.translate = '-50% 0'
    } else next.left = `${Math.max(margin, rect.left)}px`
    if (flip) next.bottom = `${window.innerHeight - rect.top + gap}px`
    else next.top = `${rect.bottom + gap}px`
    style.value = next
  }

  function show(): void {
    open.value = true
    void nextTick(place)
  }

  function hide(): void {
    open.value = false
  }

  const onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node | null
    if (!target || trigger.value?.contains(target) || popup.value?.contains(target)) return
    hide()
  }
  const onScroll = (event: Event): void => {
    // 弹层自己内部滚动不算
    if (event.target instanceof Node && popup.value?.contains(event.target)) return
    hide()
  }
  const onResize = (): void => hide()

  watch(open, (isOpen) => {
    if (isOpen) {
      document.addEventListener('pointerdown', onPointerDown, true)
      window.addEventListener('scroll', onScroll, { capture: true, passive: true })
      window.addEventListener('resize', onResize)
    } else {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  })

  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', onResize)
  })

  return { open, trigger, style, show, hide }
}
