<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getRepo } from '@/repositories'
import { useBankStore } from '@/stores/bank'
import { useSettingsStore } from '@/stores/settings'
import { useStatsStore } from '@/stores/stats'
import { useWrongbookStore } from '@/stores/wrongbook'
import type { GlassStrength, ThemeMode } from '@/types/models'
import { saveFile } from '@/utils/platform'
import { notify } from '@/utils/notify'
import { readWallpaper } from '@/utils/wallpaper'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GCard from '@/components/glass/bridge/GCard.vue'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'
import GSwitch from '@/components/glass/bridge/GSwitch.vue'
import GTabs from '@/components/glass/bridge/GTabs.vue'

const settings = useSettingsStore()
const bank = useBankStore()
const wrongbook = useWrongbookStore()
const stats = useStatsStore()

const storage = ref('')
const confirmClear = ref(false)
const backupInput = ref<HTMLInputElement | null>(null)
const wallpaperInput = ref<HTMLInputElement | null>(null)
const subjectDraft = ref(settings.settings.aiSubject)

const strengths = [
  { value: 'high', label: '高', 'aria-label': '玻璃强度 高' },
  { value: 'medium', label: '中', 'aria-label': '玻璃强度 中' },
  { value: 'off', label: '关', 'aria-label': '玻璃强度 关' },
]

const themes = [
  { value: 'system', label: '跟随系统', 'aria-label': '主题 跟随系统' },
  { value: 'light', label: '浅色', 'aria-label': '主题 浅色' },
  { value: 'dark', label: '深色', 'aria-label': '主题 深色' },
]

const strengthNote: Record<GlassStrength, string> = {
  high: 'WebGL2 液态玻璃引擎：折射、膨胀、凝结全部开启。',
  medium: '只保留 CSS 玻璃（背景模糊 + 玻璃配色），不跑 WebGL。老旧安卓 WebView 掉帧时用。',
  off: '纯色面板，不做任何模糊。最省电。',
}

const counts = [0, 10, 20, 30, 50, 100].map((count) => ({ value: String(count), label: count === 0 ? '全部' : `${count} 题` }))
const times = [0, 30, 60, 90, 120].map((time) => ({ value: String(time), label: time === 0 ? '不限时' : `${time} 秒 / 题` }))
const goals = [10, 20, 30, 50, 100, 200].map((count) => ({ value: String(count), label: `${count} 题` }))
const topN = [5, 8, 10, 15].map((n) => ({ value: String(n), label: `Top ${n}` }))
const memoryNew = [5, 10, 20, 30, 50, 100].map((count) => ({ value: String(count), label: `${count} 题` }))
const memoryReview = [0, 50, 100, 200, 500].map((count) => ({ value: String(count), label: count === 0 ? '不限' : `${count} 题` }))

onMounted(async () => {
  const repo = await getRepo()
  storage.value = repo.kind === 'sqlite' ? 'SQLite（Tauri）' : 'IndexedDB（浏览器）'
  subjectDraft.value = settings.settings.aiSubject
})

async function exportBackup(): Promise<void> {
  const ok = await saveFile(`lumina-backup-${new Date().toISOString().slice(0, 10)}.json`, await bank.exportBackup())
  if (ok) notify('已导出备份', 'success')
}

async function onBackupFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    await bank.importBackup(file, 'replace')
    await Promise.all([wrongbook.load(), stats.load()])
    notify('已恢复备份', 'success')
  } catch (error) {
    notify(`恢复失败：${(error as Error).message}`, 'error')
  }
}

async function clearAll(): Promise<void> {
  confirmClear.value = false
  await bank.clearAll()
  await Promise.all([wrongbook.load(), stats.load()])
  notify('已清空所有数据', 'info')
}

function saveSubject(): void {
  if (subjectDraft.value !== settings.settings.aiSubject) void settings.update({ aiSubject: subjectDraft.value.trim() })
}

async function onWallpaperFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    await settings.update({ wallpaper: await readWallpaper(file) })
    notify('壁纸已更新', 'success')
  } catch (error) {
    notify(`壁纸设置失败：${(error as Error).message}`, 'error')
  }
}

function clearWallpaper(): void {
  void settings.update({ wallpaper: '' })
  notify('已恢复默认背景', 'info')
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header>
      <h1 class="text-title font-semibold">设置</h1>
      <p class="text-body-sm text-[var(--ink-muted)]">外观、练习默认值、问 AI 与数据管理。</p>
    </header>

    <GCard class="flex flex-col gap-4 p-5" data-testid="settings-appearance">
      <h2 class="text-body font-semibold">外观</h2>
      <div class="flex flex-col gap-2">
        <span class="g-label">玻璃强度</span>
        <GTabs
          :model-value="settings.settings.glassStrength"
          :options="strengths"
          aria-label="玻璃强度"
          class="self-start"
          data-testid="glass-strength"
          @update:model-value="(value) => settings.update({ glassStrength: value as GlassStrength })"
        />
        <p class="text-caption text-[var(--ink-muted)]" data-testid="glass-note">{{ strengthNote[settings.settings.glassStrength] }}</p>
      </div>
      <div class="flex flex-col gap-2">
        <span class="g-label">主题</span>
        <GTabs
          :model-value="settings.settings.theme"
          :options="themes"
          aria-label="主题"
          class="self-start"
          data-testid="theme-tabs"
          @update:model-value="(value) => settings.update({ theme: value as ThemeMode })"
        />
      </div>
      <div class="flex flex-col gap-2">
        <span class="g-label">壁纸</span>
        <div class="flex flex-wrap items-center gap-2">
          <GBtn size="sm" data-testid="wallpaper-pick" @click="wallpaperInput?.click()">选择图片</GBtn>
          <GBtn size="sm" :disabled="!settings.settings.wallpaper" data-testid="wallpaper-clear" @click="clearWallpaper">恢复默认</GBtn>
          <input ref="wallpaperInput" type="file" class="hidden" accept="image/*" data-testid="wallpaper-input" @change="onWallpaperFile" />
        </div>
        <p class="text-caption text-[var(--ink-muted)]">壁纸只存在本机，玻璃会折射它。</p>
        <img
          v-if="settings.settings.wallpaper"
          :src="settings.settings.wallpaper"
          alt=""
          class="h-24 w-40 rounded-xl object-cover"
          data-testid="wallpaper-preview"
        />
      </div>
    </GCard>

    <GCard class="flex flex-col gap-4 p-5" data-testid="settings-practice">
      <h2 class="text-body font-semibold">练习默认值与每日目标</h2>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <GSelect
          :model-value="String(settings.settings.defaultCount)"
          :options="counts"
          label="题量"
          data-testid="default-count"
          @update:model-value="(value) => settings.update({ defaultCount: Number(value) })"
        />
        <GSelect
          :model-value="String(settings.settings.defaultTimed)"
          :options="times"
          label="限时"
          data-testid="default-timed"
          @update:model-value="(value) => settings.update({ defaultTimed: Number(value) })"
        />
        <GSelect
          :model-value="String(settings.settings.dailyGoal)"
          :options="goals"
          label="每日目标"
          data-testid="daily-goal"
          @update:model-value="(value) => settings.update({ dailyGoal: Number(value) })"
        />
      </div>
      <div class="flex flex-wrap gap-x-8 gap-y-3">
        <div class="flex items-center gap-3">
          <GSwitch :model-value="settings.settings.defaultShuffleOptions" @update:model-value="(value) => settings.update({ defaultShuffleOptions: value })" />
          <span class="text-body-sm">打乱选项</span>
        </div>
        <div class="flex items-center gap-3">
          <GSwitch :model-value="settings.settings.defaultShowExplanation" @update:model-value="(value) => settings.update({ defaultShowExplanation: value })" />
          <span class="text-body-sm">显示解析</span>
        </div>
      </div>
    </GCard>

    <GCard class="flex flex-col gap-4 p-5" data-testid="settings-memory">
      <h2 class="text-body font-semibold">记忆计划</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <GSelect
          :model-value="String(settings.settings.memoryNewPerDay)"
          :options="memoryNew"
          label="每日新学"
          data-testid="memory-new-per-day"
          @update:model-value="(value) => settings.update({ memoryNewPerDay: Number(value) })"
        />
        <GSelect
          :model-value="String(settings.settings.memoryReviewPerDay)"
          :options="memoryReview"
          label="每日复习上限"
          data-testid="memory-review-per-day"
          @update:model-value="(value) => settings.update({ memoryReviewPerDay: Number(value) })"
        />
      </div>
    </GCard>

    <GCard class="flex flex-col gap-3 p-5" data-testid="settings-ai">
      <h2 class="text-body font-semibold">问 AI</h2>
      <label class="flex flex-col gap-1.5">
        <span class="g-label">学科（留空则取题库的学科）</span>
        <input v-model="subjectDraft" class="g-field" placeholder="例如：计算机网络" data-testid="ai-subject" @blur="saveSubject" />
      </label>
      <GSelect
        :model-value="String(settings.settings.weakTopN)"
        :options="topN"
        label="薄弱知识点 Top N"
        data-testid="weak-top-n"
        @update:model-value="(value) => settings.update({ weakTopN: Number(value) })"
      />
    </GCard>

    <GCard class="flex flex-col gap-3 p-5" data-testid="settings-data">
      <h2 class="text-body font-semibold">数据</h2>
      <p class="text-body-sm text-[var(--ink-muted)]">当前存储：<strong data-testid="storage-kind">{{ storage || '—' }}</strong>。所有数据只保存在本机。</p>
      <div class="flex flex-wrap gap-2">
        <GBtn size="sm" data-testid="backup-export" @click="exportBackup">导出备份</GBtn>
        <GBtn size="sm" data-testid="backup-import" @click="backupInput?.click()">恢复备份</GBtn>
        <GBtn size="sm" data-testid="clear-all" @click="confirmClear = true">清空所有数据</GBtn>
        <input ref="backupInput" type="file" class="hidden" accept=".json" data-testid="backup-input" @change="onBackupFile" />
      </div>
    </GCard>

    <GCard class="flex flex-col gap-2 p-5 text-body-sm text-[var(--ink-muted)]">
      <h2 class="text-body font-semibold text-[var(--ink)]">关于</h2>
      <p>琉明 Lumina 0.1.0 · Vue 3 + Vite + TypeScript + Tauri v2 · UI 来自 liquid-glass（MIT）。</p>
      <p>桌面与安卓用 SQLite，浏览器用 IndexedDB；同一份 src/ 三端共用。</p>
    </GCard>

    <GDialog
      :open="confirmClear"
      title="清空所有数据"
      description="题库、错题、笔记与练习记录都会被删除。"
      :actions="[
        { label: '取消', variant: 'quiet' },
        { label: '清空', variant: 'destructive', onClick: clearAll },
      ]"
      @update:open="(value) => (confirmClear = value)"
    >
      <p class="text-body-sm text-[var(--ink-muted)]">此操作无法撤销，建议先导出备份。</p>
    </GDialog>
  </div>
</template>
