<script setup lang="ts">
import { GlassToaster } from '@/components/glass/glass-toast'
import { useGlass } from '@/composables/useGlass'
import { dismissFallbackToast, useFallbackToasts } from '@/composables/useToast'
import { isDesktop } from '@/utils/platform'
import ReactGlass from './ReactGlass.vue'

const { high } = useGlass()
const items = useFallbackToasts()

// gather：整页随提示倾斜的 WebGL 效果，练习时太抢戏，关掉。
// 桌面端把提示放到自绘标题栏下面，不挡住窗口的关闭按钮。
const rprops = { gather: false, side: 'top', align: 'end', offset: isDesktop() ? 52 : 16 }
</script>

<template>
  <ReactGlass v-if="high" :component="GlassToaster" :rprops="rprops" :slot="false" />
  <div v-else class="g-toasts" aria-live="polite">
    <div v-for="item in items" :key="item.id" class="g-toast" :class="`is-${item.type}`" @click="dismissFallbackToast(item.id)">
      <strong>{{ item.title }}</strong>
      <span v-if="item.description">{{ item.description }}</span>
    </div>
  </div>
</template>
