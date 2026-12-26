import { createElement, type ReactElement } from 'react'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/glass/glass-dropdown-menu'

export interface MenuItem {
  key: string
  label: string
  destructive?: boolean
  disabled?: boolean
  /** 在这一项之前画一条分隔线 */
  separator?: boolean
}

export interface MenuTreeProps {
  items: MenuItem[]
  /** 触发器的文字；给了 icon 就是纯图标按钮 */
  label?: string
  /** 触发器图标的 SVG path */
  icon?: string
  ariaLabel?: string
  align?: 'start' | 'center' | 'end'
  disabled?: boolean
  /** 展开 / 收起的节奏 */
  tempo?: 'default' | 'quick'
  className?: string
  /** 触发器上的透传属性（data-testid 等） */
  triggerProps?: Record<string, unknown>
  onSelect: (key: string) => void
}

/** 组合出一棵完整的下拉菜单 React 树（原库的动作菜单：从打开它的控件里涌出来）。 */
export function menuTree(props: MenuTreeProps): ReactElement {
  const trigger = props.icon
    ? createElement(
        'svg',
        { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        createElement('path', { d: props.icon }),
      )
    : createElement('span', null, props.label ?? '')
  return createElement(
    GlassDropdownMenu,
    { modal: false, tempo: props.tempo },
    createElement(
      GlassDropdownMenuTrigger,
      { 'aria-label': props.ariaLabel, disabled: props.disabled, className: props.className, ...props.triggerProps },
      trigger,
    ),
    createElement(
      GlassDropdownMenuContent,
      { align: props.align ?? 'end' },
      props.items.flatMap((item) => [
        ...(item.separator ? [createElement(GlassDropdownMenuSeparator, { key: `${item.key}-sep` })] : []),
        createElement(
          GlassDropdownMenuItem,
          { key: item.key, destructive: item.destructive, disabled: item.disabled, onSelect: () => props.onSelect(item.key) },
          item.label,
        ),
      ]),
    ),
  )
}
