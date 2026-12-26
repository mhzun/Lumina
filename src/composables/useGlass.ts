import { computed } from 'vue'
import { useSettingsStore } from '@/stores/settings'

/**
 * 玻璃强度：「高」= WebGL2 液态玻璃引擎；「中」= 原库的 CSS 玻璃降级样式（backdrop-filter）；
 * 「关」= 纯色面板，不做任何模糊。老旧安卓 WebView 掉帧时在这里降级。
 */
export function useGlass() {
  const store = useSettingsStore()
  const strength = computed(() => store.settings.glassStrength)
  const high = computed(() => strength.value === 'high')
  const medium = computed(() => strength.value === 'medium')
  return { strength, high, medium }
}
