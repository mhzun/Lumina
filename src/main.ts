import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'katex/dist/katex.min.css'
import './styles/main.css'
import App from './App.vue'
import { router } from './router'

/** 不要浏览器自带的右键菜单。 */
window.addEventListener(
  'contextmenu',
  (event) => {
    event.preventDefault()
  },
  { capture: true },
)

/** 除输入框与带 data-selectable 的区域（AI 提示词）外，文字不能复制、剪切、拖走。 */
const editable = (target: EventTarget | null): boolean => target instanceof Element && !!target.closest('input, textarea, [data-selectable]')
for (const type of ['copy', 'cut', 'dragstart'] as const) {
  window.addEventListener(
    type,
    (event) => {
      if (!editable(event.target)) event.preventDefault()
    },
    { capture: true },
  )
}

createApp(App).use(createPinia()).use(router).mount('#app')
