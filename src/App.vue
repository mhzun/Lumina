<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterView } from 'vue-router'
import { router } from '@/router'
import { useBankStore } from '@/stores/bank'
import { useMemoryStore } from '@/stores/memory'
import { usePracticeStore } from '@/stores/practice'
import { useSettingsStore } from '@/stores/settings'
import { useStatsStore } from '@/stores/stats'
import { useWrongbookStore } from '@/stores/wrongbook'
import { refreshGlassLayout } from '@/utils/glass'
import { notify } from '@/utils/notify'
import { isDesktop } from '@/utils/platform'
import NavBar from '@/components/layout/NavBar.vue'
import TitleBar from '@/components/layout/TitleBar.vue'
import Wallpaper from '@/components/layout/Wallpaper.vue'
import GToaster from '@/components/glass/bridge/GToaster.vue'

const settings = useSettingsStore()
const bank = useBankStore()
const wrongbook = useWrongbookStore()
const stats = useStatsStore()
const practice = usePracticeStore()
const memory = useMemoryStore()

const desktop = isDesktop()
const booted = ref(false)

// 页面切换动画的方向：按底部导航的顺序，往后切从右侧进来，往回切从左侧进来。
const order = ['/home', '/practice', '/banks', '/wrongbook', '/stats', '/settings']
const direction = ref<'next' | 'prev'>('next')
router.afterEach((to, from) => {
  const a = order.indexOf(from.path)
  const b = order.indexOf(to.path)
  direction.value = a >= 0 && b >= 0 && b < a ? 'prev' : 'next'
})

/** 切换动画结束后，玻璃要重新量一遍并重拍背后的页面（否则会留着上一页的画面，位置对不上）。 */
function onPageEntered(): void {
  refreshGlassLayout()
  requestAnimationFrame(() => requestAnimationFrame(refreshGlassLayout))
}

onMounted(async () => {
  document.documentElement.dataset.window = desktop ? 'tauri' : 'web'
  // 设置（主题 / 玻璃强度 / 每日目标）读出来之后再渲染页面，首屏不会用错主题与默认值
  await settings.load()
  booted.value = true
  await bank.load()
  await Promise.all([wrongbook.load(), stats.load(), memory.load()])
  // 上次没做完的练习（崩溃 / 刷新 / 意外退出）：恢复回内存，回到练习页就能接着做
  if (!(await memory.restore()) && (await practice.restore())) notify('已恢复上次没做完的练习', 'info')
  setTimeout(refreshGlassLayout, 300)
})
</script>

<template>
  <div class="relative min-h-full">
    <!-- 背景纯色形状：给玻璃一点可折射的内容 -->
    <div class="stage-blob -top-24 -left-24 size-96 bg-[var(--blob-a)]" />
    <div class="stage-blob top-1/3 -right-24 size-80 bg-[var(--blob-b)]" />
    <div class="stage-blob bottom-0 left-1/3 size-72 bg-[var(--blob-c)]" />
    <Wallpaper />

    <TitleBar v-if="desktop" />

    <main class="relative z-10 mx-auto w-full max-w-5xl px-4 pb-28" :class="desktop ? 'pt-14' : 'pt-4 lg:pt-6'">
      <!-- 页面缓存 + 切换动画：来回切页时玻璃不用重新搭建，切换过程中也不会闪回退样式 -->
      <RouterView v-if="booted" v-slot="{ Component, route }">
        <Transition :name="`page-${direction}`" mode="out-in" @after-enter="onPageEntered">
          <KeepAlive>
            <component :is="Component" :key="route.path" />
          </KeepAlive>
        </Transition>
      </RouterView>
    </main>

    <NavBar />

    <GToaster />
  </div>
</template>
