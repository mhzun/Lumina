<script setup lang="ts">
import { useSettingsStore } from '@/stores/settings'

const settings = useSettingsStore()
</script>

<template>
  <!-- 用 <img> 而不是 CSS background：玻璃引擎的页面快照能画 <img>，壁纸才会被折射 -->
  <img
    v-if="settings.settings.wallpaper"
    :src="settings.settings.wallpaper"
    alt=""
    class="pointer-events-none fixed inset-0 z-0 size-full object-cover select-none"
    data-testid="wallpaper"
  />
</template>
