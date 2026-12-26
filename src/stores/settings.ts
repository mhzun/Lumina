import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { DEFAULT_SETTINGS, type AppSettings } from '@/types/models'
import { getRepo } from '@/repositories'
import { refreshGlassTone } from '@/utils/glass'

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]

export const useSettingsStore = defineStore('settings', () => {
  const settings = reactive<AppSettings>({ ...DEFAULT_SETTINGS })
  const ready = ref(false)
  const systemDark = ref(false)

  if (typeof window !== 'undefined' && window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    systemDark.value = media.matches
    media.addEventListener('change', (event) => {
      systemDark.value = event.matches
    })
  }

  /** 深色模式跟随系统（默认），也可在设置里固定。 */
  const resolvedTheme = computed<'light' | 'dark'>(() => {
    if (settings.theme === 'system') return systemDark.value ? 'dark' : 'light'
    return settings.theme
  })

  function applyToDom(): void {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.dataset.theme = resolvedTheme.value
    root.dataset.glassStrength = settings.glassStrength
    root.style.colorScheme = resolvedTheme.value
    // 同一帧里把玻璃宿主的文字色调改过来，切到浅色时不会先白一会儿才变黑。
    refreshGlassTone()
  }

  watch([resolvedTheme, () => settings.glassStrength], applyToDom, { immediate: true })

  async function load(): Promise<void> {
    const repo = await getRepo()
    const stored = await repo.getSettings()
    for (const key of KEYS) {
      const value = stored[key]
      if (value !== undefined && typeof value === typeof DEFAULT_SETTINGS[key]) {
        // @ts-expect-error 键与值类型一一对应
        settings[key] = value
      }
    }
    applyToDom()
    ready.value = true
  }

  async function update(patch: Partial<AppSettings>): Promise<void> {
    Object.assign(settings, patch)
    const repo = await getRepo()
    await repo.putSettings({ ...patch })
  }

  return { settings, ready, resolvedTheme, load, update, applyToDom }
})
