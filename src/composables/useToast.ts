import { ref } from 'vue'

export interface FallbackToast {
  id: number
  title: string
  description?: string
  type: 'default' | 'success' | 'error' | 'info' | 'warning'
}

const items = ref<FallbackToast[]>([])
let nextId = 1

/** 玻璃强度不是「高」时用的纯 Vue 提示（没有 WebGL 引擎，也不做任何模糊）。 */
export function pushFallbackToast(toast: Omit<FallbackToast, 'id'>): void {
  const id = nextId++
  items.value = [...items.value, { ...toast, id }]
  setTimeout(() => {
    items.value = items.value.filter((item) => item.id !== id)
  }, 3200)
}

export function dismissFallbackToast(id: number): void {
  items.value = items.value.filter((item) => item.id !== id)
}

export function useFallbackToasts() {
  return items
}
