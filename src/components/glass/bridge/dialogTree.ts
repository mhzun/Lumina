import { createElement, type ReactElement } from 'react'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/glass/glass-dialog'
import { VueSlot } from './vueSlot'

export interface DialogAction {
  label: string
  variant?: 'quiet' | 'solid' | 'destructive'
  value?: string
  onClick?: () => unknown
}

export interface DialogTreeProps {
  open: boolean
  title?: string
  description?: string
  actions?: DialogAction[]
  dim?: number
  tint?: number
  blur?: number
  /** 面板宽度类，原库默认 w-[min(28rem,calc(100%-2rem))] */
  widthClass?: string
  onOpenChange?: (open: boolean) => void
}

/** 组合出一棵完整的对话框 React 树：正文交给 Vue（`body` 由 Teleport 填充），按钮由 actions 生成。 */
export function dialogTree(props: DialogTreeProps & { body: HTMLElement }): ReactElement {
  const actions = (props.actions ?? []).map((action) =>
    createElement(
      GlassDialogClose,
      {
        key: action.label,
        variant: action.variant ?? 'quiet',
        value: action.value,
        onClick: action.onClick,
      },
      action.label,
    ),
  )
  return createElement(
    GlassDialog,
    { open: props.open, onOpenChange: (open: boolean) => props.onOpenChange?.(open) },
    createElement(
      GlassDialogContent,
      { dim: props.dim, tint: props.tint, blur: props.blur, className: props.widthClass },
      props.title ? createElement(GlassDialogTitle, { key: 'title' }, props.title) : null,
      props.description ? createElement(GlassDialogDescription, { key: 'description' }, props.description) : null,
      createElement('div', { key: 'body', className: 'min-h-0 overflow-y-auto' }, createElement(VueSlot, { host: props.body })),
      actions.length ? createElement(GlassDialogFooter, { key: 'footer' }, ...actions) : null,
    ),
  )
}
