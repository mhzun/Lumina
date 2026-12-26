import { createElement, type ReactElement } from 'react'

/**
 * React 树里的一块「Vue 插槽」：占位 div 交给 React 管，Vue 的内容由 Teleport 挂进 `host`。
 * React 不知道 `host` 的子节点，所以它永远不会被 React 的重渲染清掉。
 * `display: contents` 让占位与 host 都不产生盒子，玻璃宿主的 flex / grid 布局照常生效。
 */
export function VueSlot({ host }: { host: HTMLElement }): ReactElement {
  return createElement('div', {
    ref: (el: HTMLDivElement | null) => {
      if (el && host.parentElement !== el) el.appendChild(host)
    },
    style: { display: 'contents' },
  })
}
