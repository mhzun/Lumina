<script setup lang="ts">
import { computed } from 'vue'
import type { TrendPoint } from '@/stores/stats'

const props = defineProps<{ points: TrendPoint[] }>()

const W = 640
const H = 200
const PAD = { l: 38, r: 12, t: 12, b: 26 }

const x = (index: number): number => PAD.l + (index / Math.max(1, props.points.length - 1)) * (W - PAD.l - PAD.r)
const y = (value: number): number => PAD.t + (1 - value) * (H - PAD.t - PAD.b)

const line = computed(() => props.points.map((point, i) => `${x(i)},${y(point.accuracy)}`).join(' '))
const dots = computed(() => props.points.map((point, i) => ({ x: x(i), y: y(point.accuracy), point })))
const grid = [0, 0.5, 1]
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${H}`" class="h-auto w-full" role="img" aria-label="最近 14 天正确率趋势" data-testid="trend-chart">
    <g v-for="value in grid" :key="value">
      <line :x1="PAD.l" :x2="W - PAD.r" :y1="y(value)" :y2="y(value)" stroke="var(--line)" stroke-width="1" />
      <text :x="PAD.l - 6" :y="y(value) + 4" text-anchor="end" font-size="10" fill="var(--ink-faint)">{{ Math.round(value * 100) }}%</text>
    </g>

    <polyline :points="line" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />

    <circle v-for="dot in dots" :key="dot.point.day" :cx="dot.x" :cy="dot.y" r="3.5" fill="var(--accent)">
      <title>{{ dot.point.label }}：{{ dot.point.total }} 题，正确率 {{ Math.round(dot.point.accuracy * 100) }}%</title>
    </circle>

    <text
      v-for="(point, i) in points"
      :key="point.day"
      :x="x(i)"
      :y="H - 8"
      text-anchor="middle"
      font-size="10"
      fill="var(--ink-faint)"
      :opacity="i % 2 === 0 ? 1 : 0"
    >
      {{ point.label }}
    </text>
  </svg>
</template>
