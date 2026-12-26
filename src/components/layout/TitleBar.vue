<script setup lang="ts">
/**
 * 桌面端自绘的标题栏：窗口不带系统边框与控制按钮，拖动区、最小化 / 最大化 / 关闭都在这里。
 * 只在桌面 Tauri 里渲染（安卓与浏览器没有系统窗口）。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'

const maximized = ref(false)
const appWindow = getCurrentWindow()
let unlisten: (() => void) | null = null

async function sync(): Promise<void> {
  maximized.value = await appWindow.isMaximized()
}

async function minimize(): Promise<void> {
  await appWindow.minimize()
}

async function toggleMaximize(): Promise<void> {
  await appWindow.toggleMaximize()
  await sync()
}

async function close(): Promise<void> {
  await appWindow.close()
}

onMounted(async () => {
  await sync()
  unlisten = await appWindow.onResized(() => void sync())
})

onBeforeUnmount(() => unlisten?.())
</script>

<template>
  <header class="titlebar" data-tauri-drag-region data-testid="titlebar">
    <span class="titlebar-title" data-tauri-drag-region>琉明 Lumina</span>
    <div class="titlebar-controls">
      <button type="button" class="win-btn" aria-label="最小化" data-testid="window-minimize" @click="minimize">
        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden>
          <path d="M5 12h14" />
        </svg>
      </button>
      <button type="button" class="win-btn" :aria-label="maximized ? '还原' : '最大化'" data-testid="window-maximize" @click="toggleMaximize">
        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden>
          <path v-if="maximized" d="M8 8V6h10v10h-2M6 8h10v10H6z" />
          <path v-else d="M6 6h12v12H6z" />
        </svg>
      </button>
      <button type="button" class="win-btn is-close" aria-label="关闭" data-testid="window-close" @click="close">
        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  </header>
</template>
