<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useAttrs } from 'vue'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { dialogTree, type DialogAction, type DialogTreeProps } from './dialogTree'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    description?: string
    actions?: DialogAction[]
    dim?: number
    tint?: number
    blur?: number
    widthClass?: string
  }>(),
  { actions: () => [] },
)

const emit = defineEmits<{ 'update:open': [open: boolean]; action: [value: string] }>()
const attrs = useAttrs()
const { high } = useGlass()

// 正文由 Vue 渲染，经 Teleport 放进 React 对话框里的滚动容器。
const bodyHost = document.createElement('div')
bodyHost.style.display = 'contents'

const DialogTree = (treeProps: DialogTreeProps) => dialogTree({ ...treeProps, body: bodyHost })

const rprops = computed<DialogTreeProps>(() => ({
  open: props.open,
  title: props.title,
  description: props.description,
  actions: props.actions.map((action) => ({
    ...action,
    onClick: () => {
      action.onClick?.()
      emit('action', action.value ?? action.label)
    },
  })),
  dim: props.dim,
  tint: props.tint,
  blur: props.blur,
  widthClass: [props.widthClass, attrs.class as string | undefined].filter(Boolean).join(' ') || undefined,
  onOpenChange: (open: boolean) => emit('update:open', open),
}))

function fallbackAction(action: DialogAction): void {
  action.onClick?.()
  emit('action', action.value ?? action.label)
  emit('update:open', false)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) emit('update:open', false)
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport v-if="high" :to="bodyHost"><slot /></Teleport>
  <ReactGlass v-if="high" :component="DialogTree" :rprops="rprops" :slot="false" />
  <div v-else-if="open" class="g-dialog-backdrop" @click.self="emit('update:open', false)">
    <div class="g-dialog-pane" :class="widthClass" role="dialog" aria-modal="true" :aria-label="title">
      <h2 v-if="title" class="g-dialog-title">{{ title }}</h2>
      <p v-if="description" class="g-dialog-desc">{{ description }}</p>
      <div class="min-h-0 overflow-y-auto"><slot /></div>
      <div v-if="actions.length" class="g-dialog-footer">
        <button
          v-for="action in actions"
          :key="action.label"
          type="button"
          class="g-dialog-action"
          :class="`is-${action.variant ?? 'quiet'}`"
          @click="fallbackAction(action)"
        >
          {{ action.label }}
        </button>
      </div>
    </div>
  </div>
</template>
