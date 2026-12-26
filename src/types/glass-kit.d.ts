/**
 * liquid-glass 是 React 19 组件库，原样放在 src/components/glass/ 下（不参与类型检查，见 tsconfig exclude）。
 * 这里声明我们实际用到的模块与成员，作为桥接层的类型入口：
 * 类型只覆盖本项目用到的 props，签名以组件源码为准。
 */

declare module '@/components/glass/glass-layer' {
  import type { ComponentType, ReactNode } from 'react'
  export type GlassMaterial = 'clear' | 'tinted'
  export type GlassOptics = Record<string, unknown>
  export const GLASS_CSS: string
  export const lightGlass: (host: Element) => void
  export const GlassLayer: ComponentType<Record<string, unknown>>
  export const GlassStyles: ComponentType<Record<string, never>>
  export const GlassSwap: ComponentType<{ children?: ReactNode }>
}

declare module '@/components/glass/engine' {
  export type GlassTempo = 'default' | 'quick'
  export function setGlassTempo(tempo: GlassTempo): void
  export function glassTempo(): GlassTempo
  /** 元素所处的底色：向上找到第一个有背景色的祖先。 */
  export function surfaceColorOf(el: Element | null): string
}

declare module '@/components/glass/glass-card' {
  import type { ComponentType, CSSProperties, ReactNode } from 'react'
  import type { GlassMaterial, GlassOptics } from '@/components/glass/glass-layer'
  export interface GlassCardProps {
    children?: ReactNode
    material?: GlassMaterial
    tint?: number
    blur?: number
    live?: boolean
    optics?: GlassOptics
    className?: string
    style?: CSSProperties
    [key: string]: unknown
  }
  export const GlassCard: ComponentType<GlassCardProps>
}

declare module '@/components/glass/glass-button' {
  import type { ComponentType, ReactNode } from 'react'
  import type { GlassMaterial } from '@/components/glass/glass-layer'
  export type GlassButtonSize = 'sm' | 'md' | 'lg' | 'xl'
  export interface GlassButtonProps {
    children?: ReactNode
    material?: GlassMaterial
    size?: GlassButtonSize
    icon?: ReactNode
    iconPosition?: 'start' | 'end'
    tint?: number
    pull?: boolean
    asChild?: boolean
    tempo?: 'default' | 'quick'
    className?: string
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    onClick?: (event: unknown) => unknown
    [key: string]: unknown
  }
  export const GlassButton: ComponentType<GlassButtonProps>
}

declare module '@/components/glass/glass-badge' {
  import type { ComponentType } from 'react'
  export interface GlassBadgeProps {
    children: string
    dotColor?: string
    speed?: number
    tint?: number
    className?: string
  }
  export const GlassBadge: ComponentType<GlassBadgeProps>
}

declare module '@/components/glass/glass-tabs' {
  import type { ComponentType, ReactNode } from 'react'
  export interface GlassTabOption {
    value: string
    label: ReactNode
    icon?: ReactNode
    'aria-label'?: string
  }
  export interface GlassTabsProps {
    options: readonly GlassTabOption[]
    value: string | null
    onValueChange: (value: string) => void
    'aria-label': string
    orientation?: 'horizontal' | 'vertical'
    name?: string
    size?: 'sm' | 'md' | 'lg'
    highlightClassName?: string
    className?: string
  }
  export const GlassTabs: ComponentType<GlassTabsProps>
}

declare module '@/components/glass/glass-dialog' {
  import type { ComponentType, ReactNode } from 'react'
  export interface GlassDialogProps {
    open?: boolean
    defaultOpen?: boolean
    onOpenChange?: (open: boolean, details?: unknown) => void
    modal?: boolean
    alert?: boolean
    children?: ReactNode
    [key: string]: unknown
  }
  export interface GlassDialogContentProps {
    children?: ReactNode
    className?: string
    dim?: number
    tint?: number
    blur?: number
    inline?: boolean
    [key: string]: unknown
  }
  export interface GlassDialogCloseProps {
    variant?: 'quiet' | 'solid' | 'destructive'
    className?: string
    type?: 'button' | 'submit'
    value?: string
    action?: unknown
    onClick?: (event: unknown) => unknown
    children?: ReactNode
    [key: string]: unknown
  }
  export const GlassDialog: ComponentType<GlassDialogProps>
  export const GlassDialogTrigger: ComponentType<Record<string, unknown>>
  export const GlassDialogContent: ComponentType<GlassDialogContentProps>
  export const GlassDialogTitle: ComponentType<{ className?: string; children?: ReactNode }>
  export const GlassDialogDescription: ComponentType<{ className?: string; children?: ReactNode }>
  export const GlassDialogIcon: ComponentType<{ className?: string; children?: ReactNode }>
  export const GlassDialogFooter: ComponentType<{ className?: string; stack?: boolean; children?: ReactNode }>
  export const GlassDialogClose: ComponentType<GlassDialogCloseProps>
}

declare module '@/components/glass/glass-toast' {
  import type { ComponentType } from 'react'
  export interface GlassToastOptions {
    id?: string
    title?: string
    description?: string
    type?: 'default' | 'success' | 'error' | 'info' | 'warning' | 'loading'
    duration?: number
    action?: { label: string; onAction?: () => unknown; dismiss?: boolean }
    cancel?: { label: string; onCancel?: () => unknown }
  }
  export interface ToastFn {
    (message: string | GlassToastOptions, options?: GlassToastOptions): string
    success: (message: string | GlassToastOptions, options?: GlassToastOptions) => string
    error: (message: string | GlassToastOptions, options?: GlassToastOptions) => string
    info: (message: string | GlassToastOptions, options?: GlassToastOptions) => string
    warning: (message: string | GlassToastOptions, options?: GlassToastOptions) => string
    dismiss: (id?: string) => void
  }
  export const toast: ToastFn
  export const GlassToaster: ComponentType<Record<string, unknown>>
}

declare module '@/components/glass/controls/Switch' {
  import type { ComponentType } from 'react'
  export interface SwitchProps {
    checked?: boolean
    onChange?: (checked: boolean) => void
    label?: string
    description?: string
    theme?: 'light' | 'dark'
    color?: string
    size?: 'sm' | 'md' | 'lg'
    labelSide?: 'left' | 'right'
    disabled?: boolean
    name?: string
    [key: string]: unknown
  }
  export const Switch: ComponentType<SwitchProps>
}

declare module '@/components/glass/glass-select' {
  import type { ComponentType, ReactNode } from 'react'
  import type { GlassTempo } from '@/components/glass/engine'
  export interface GlassSelectOption {
    value: string
    label: ReactNode
    disabled?: boolean
  }
  export interface GlassSelectProps {
    label: ReactNode
    options: GlassSelectOption[]
    value?: string | null
    defaultValue?: string | null
    onValueChange?: (value: string | null) => void
    placeholder?: string
    disabled?: boolean
    name?: string
    tempo?: GlassTempo
    className?: string
  }
  export const GlassSelect: ComponentType<GlassSelectProps>
}

declare module '@/components/glass/glass-dropdown-menu' {
  import type { ComponentType, CSSProperties, ReactElement, ReactNode } from 'react'
  import type { GlassTempo } from '@/components/glass/engine'
  export interface GlassDropdownMenuProps {
    children?: ReactNode
    over?: 'center' | 'edge'
    from?: 'top' | 'bottom'
    tempo?: GlassTempo
    modal?: boolean
    [key: string]: unknown
  }
  export interface GlassDropdownMenuTriggerProps {
    children?: ReactNode
    asChild?: boolean
    className?: string
    [key: string]: unknown
  }
  export interface GlassDropdownMenuContentProps {
    children?: ReactNode
    className?: string
    sideOffset?: number
    align?: 'start' | 'center' | 'end'
    [key: string]: unknown
  }
  export interface GlassDropdownMenuItemProps {
    className?: string
    destructive?: boolean
    disabled?: boolean
    onSelect?: () => void
    children?: ReactNode
    [key: string]: unknown
  }
  export const GlassDropdownMenu: ComponentType<GlassDropdownMenuProps>
  export const GlassDropdownMenuTrigger: ComponentType<GlassDropdownMenuTriggerProps>
  export const GlassDropdownMenuContent: ComponentType<GlassDropdownMenuContentProps>
  export const GlassDropdownMenuItem: ComponentType<GlassDropdownMenuItemProps>
  export const GlassDropdownMenuSeparator: ComponentType<{ className?: string; style?: CSSProperties }>
  export type { ReactElement }
}
