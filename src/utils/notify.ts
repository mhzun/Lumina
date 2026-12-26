import { toast as glassToast } from '@/components/glass/glass-toast'
import { pushFallbackToast } from '@/composables/useToast'
import { useSettingsStore } from '@/stores/settings'

export type NotifyType = 'default' | 'success' | 'error' | 'info' | 'warning'

/** 统一的提示入口：玻璃强度「高」用原库的玻璃 Toast，否则用纯 Vue 提示。 */
export function notify(title: string, type: NotifyType = 'default', description?: string): void {
  const strength = useSettingsStore().settings.glassStrength
  if (strength === 'high') {
    glassToast({ title, description, type })
    return
  }
  pushFallbackToast({ title, description, type })
}
