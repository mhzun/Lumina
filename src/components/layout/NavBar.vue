<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWrongbookStore } from '@/stores/wrongbook'
import GCard from '@/components/glass/bridge/GCard.vue'
import GTabs from '@/components/glass/bridge/GTabs.vue'

const route = useRoute()
const router = useRouter()
const wrongbook = useWrongbookStore()

// 窄屏只留图标
const compact = ref(false)
let media: MediaQueryList | null = null
const onMedia = (event: MediaQueryListEvent): void => {
  compact.value = event.matches
}

// 24×24 线性图标（stroke 用 currentColor）
const icons: Record<string, string> = {
  home: 'M4 11.5 12 4l8 7.5V19a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1z',
  practice: 'M6 4h9l3 3v13H6zM9 9h6M9 13h6M9 17h4',
  banks: 'M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5',
  wrongbook: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 9l6 6M15 9l-6 6',
  stats: 'M5 19V11M10 19V5M15 19v-6M20 19V8M4 19h16',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
}

const items = computed(() => [
  { value: '/home', label: compact.value ? '' : '首页', icon: icons.home, 'aria-label': '首页' },
  { value: '/practice', label: compact.value ? '' : '练习', icon: icons.practice, 'aria-label': '练习' },
  { value: '/banks', label: compact.value ? '' : '题库', icon: icons.banks, 'aria-label': '题库' },
  { value: '/wrongbook', label: compact.value ? '' : '错题本', icon: icons.wrongbook, 'aria-label': '错题本' },
  { value: '/stats', label: compact.value ? '' : '统计', icon: icons.stats, 'aria-label': '统计' },
  { value: '/settings', label: compact.value ? '' : '设置', icon: icons.settings, 'aria-label': '设置' },
])

function go(value: string): void {
  if (value !== route.path) void router.push(value)
}

// 错题本的待复习数：盖在「错题本」那一项右上角。
// 不放进选项内容里——玻璃透镜滑到这一项时会把选项内容画进画布，角标会被画成半透明的。
const dock = ref<HTMLElement>()
const badge = ref<{ x: number; y: number } | null>(null)
let observer: ResizeObserver | null = null
const timers: ReturnType<typeof setTimeout>[] = []

function placeBadge(): void {
  const host = dock.value
  const tab = host?.querySelector<HTMLElement>('[aria-label="错题本"]')
  if (!host || !tab) {
    badge.value = null
    return
  }
  const a = tab.getBoundingClientRect()
  const b = host.getBoundingClientRect()
  badge.value = a.width ? { x: a.right - b.left - 4, y: a.top - b.top + 2 } : null
}

/** 玻璃组件是 React 渲染的，挂载后头几帧才落定，隔一会儿再量一次。 */
function remeasure(): void {
  void nextTick(placeBadge)
  timers.push(setTimeout(placeBadge, 200), setTimeout(placeBadge, 800))
}

onMounted(() => {
  media = window.matchMedia('(max-width: 640px)')
  compact.value = media.matches
  media.addEventListener('change', onMedia)
  remeasure()
  if (dock.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(placeBadge)
    observer.observe(dock.value)
  }
})

onBeforeUnmount(() => {
  media?.removeEventListener('change', onMedia)
  observer?.disconnect()
  timers.forEach(clearTimeout)
})

watch(items, remeasure)
</script>

<template>
  <!-- 底部居中的悬浮玻璃坞：选中项是一枚会滑动的玻璃透镜 -->
  <nav class="fixed inset-x-0 bottom-4 z-40 flex justify-center px-3" aria-label="主导航" data-testid="app-nav">
    <GCard class="nav-dock max-w-full rounded-full p-1" :class="compact ? 'is-compact' : ''">
      <div ref="dock" class="relative">
        <GTabs :model-value="route.path" :options="items" aria-label="主导航" size="lg" @update:model-value="go" />
        <span
          v-if="wrongbook.dueCount > 0 && badge"
          class="pointer-events-none absolute z-50 flex h-4 min-w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white"
          :style="{ left: `${badge.x}px`, top: `${badge.y}px` }"
          data-testid="nav-badge"
        >
          {{ wrongbook.dueCount > 99 ? '99+' : wrongbook.dueCount }}
        </span>
      </div>
    </GCard>
  </nav>
</template>
