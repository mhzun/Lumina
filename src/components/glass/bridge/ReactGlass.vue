<script setup lang="ts">
/**
 * React ↔ Vue 桥接：在一个 Vue 组件里挂载一个 React 组件（liquid-glass 的 .tsx 组件）。
 *
 * - React 组件作为 `component` 传入，其 props 以 `rprops` 传入；
 * - 默认插槽经 Teleport 注入 React 树（见 vueSlot.ts），Vue 的响应式与事件照常工作；
 * - 函数型 prop（onClick 等）换成稳定的代理：React 不会因函数身份变化而重渲染，代理每次调用都取最新的 Vue 函数，
 *   所以不会拿到过期的闭包。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { VueSlot } from './vueSlot'

// 根节点是片段（Teleport + 挂载点），透传属性由调用方放进 rprops
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    // 各家组件的 props 类型各不相同，桥接层不做约束
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    component: ComponentType<any>
    rprops?: object
    /** 是否把默认插槽作为 children 传给 React 组件 */
    slot?: boolean
  }>(),
  { rprops: () => ({}), slot: true },
)

const mountEl = ref<HTMLElement>()
const slotHost = document.createElement('div')
slotHost.style.display = 'contents'

let root: Root | null = null
const handlers = new Map<string, (...args: unknown[]) => unknown>()

function handlerFor(key: string): (...args: unknown[]) => unknown {
  let handler = handlers.get(key)
  if (!handler) {
    handler = (...args: unknown[]) => {
      const fn = (props.rprops as Record<string, unknown>)[key]
      return typeof fn === 'function' ? (fn as (...a: unknown[]) => unknown)(...args) : undefined
    }
    handlers.set(key, handler)
  }
  return handler
}

function resolveProps(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props.rprops as Record<string, unknown>)) {
    out[key] = typeof value === 'function' ? handlerFor(key) : value
  }
  return out
}

/** 函数不参与比较：值没变就不让 React 重渲染。 */
function signatureOf(source: object): string {
  const plain: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) plain[key] = typeof value === 'function' ? '__fn__' : value
  try {
    return JSON.stringify(plain)
  } catch {
    return String(Math.random())
  }
}

let lastSignature = ''
let lastComponent: unknown = null
let lastSlot = true

function render(): void {
  if (!root) return
  const component = props.component as ComponentType<Record<string, unknown>>
  const resolved = resolveProps()
  // 只有真的要把插槽当 children 时才传第三个参数：createElement 的三参形式会覆盖 props.children
  // （传 undefined 也会），那样传了 children prop 的组件（如 GlassBadge）会拿到 undefined。
  if (props.slot) root.render(createElement(component, resolved, createElement(VueSlot, { host: slotHost })))
  else root.render(createElement(component, resolved))
}

onMounted(() => {
  if (!mountEl.value) return
  root = createRoot(mountEl.value)
  lastComponent = props.component
  lastSlot = props.slot
  lastSignature = signatureOf(props.rprops)
  render()
})

watch(
  () => [props.component, props.slot, signatureOf(props.rprops)] as const,
  ([component, slot, signature]) => {
    if (component === lastComponent && slot === lastSlot && signature === lastSignature) return
    lastComponent = component
    lastSlot = slot
    lastSignature = signature
    render()
  },
)

onBeforeUnmount(() => {
  root?.unmount()
  root = null
})
</script>

<template>
  <Teleport :to="slotHost"><slot /></Teleport>
  <div ref="mountEl" style="display: contents" />
</template>
