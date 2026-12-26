<script setup lang="ts">
/**
 * 动作菜单：玻璃强度「高」用原库的 GlassDropdownMenu，「中 / 关」用自绘的菜单。
 */
import { computed, ref, useAttrs, useId } from 'vue'
import { useGlass } from '@/composables/useGlass'
import ReactGlass from './ReactGlass.vue'
import { menuTree, type MenuItem } from './menuTree'
import { toReactAttrs } from './reactAttrs'
import { useAnchoredPopup } from './popup'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    items: MenuItem[]
    label?: string
    /** 触发器图标的 SVG path；给了它就是纯图标按钮 */
    icon?: string
    ariaLabel?: string
    align?: 'start' | 'center' | 'end'
    disabled?: boolean
  }>(),
  { ariaLabel: '更多操作', align: 'end' },
)

const emit = defineEmits<{ select: [key: string] }>()

const attrs = useAttrs()
const { high } = useGlass()
const menuId = useId()

const MenuTree = (treeProps: Omit<Parameters<typeof menuTree>[0], 'onSelect'>) => menuTree({ ...treeProps, onSelect: (key) => emit('select', key) })

const rprops = computed(() => {
  const { className: _class, ...triggerProps } = toReactAttrs(attrs)
  return {
    items: props.items,
    label: props.label,
    icon: props.icon,
    ariaLabel: props.ariaLabel,
    align: props.align,
    disabled: props.disabled,
    // 展开 / 收起更快：原库默认的节奏偏慢
    tempo: 'quick',
    className: [props.icon ? 'w-10! px-0!' : '', attrs.class].filter(Boolean).join(' ') || undefined,
    triggerProps,
  }
})

// —— 降级实现 ——
const popup = ref<HTMLElement>()
const { open, trigger, style, show, hide } = useAnchoredPopup(popup, props.align)
const active = ref(-1)

function openMenu(): void {
  if (props.disabled || !props.items.length) return
  active.value = props.items.findIndex((item) => !item.disabled)
  show()
}

function choose(index: number): void {
  const item = props.items[index]
  if (!item || item.disabled) return
  hide()
  trigger.value?.focus()
  emit('select', item.key)
}

function move(step: number): void {
  const count = props.items.length
  if (!count) return
  let next = active.value
  for (let i = 0; i < count; i++) {
    next = (next + step + count) % count
    if (!props.items[next]?.disabled) break
  }
  active.value = next
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) openMenu()
    else move(event.key === 'ArrowDown' ? 1 : -1)
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!open.value) openMenu()
    else choose(active.value)
    return
  }
  if (event.key === 'Escape' || event.key === 'Tab') hide()
}
</script>

<template>
  <ReactGlass v-if="high" :component="MenuTree" :rprops="rprops" :slot="false" />

  <button
    v-else
    ref="trigger"
    v-bind="attrs"
    type="button"
    class="g-menu-trigger"
    :class="icon ? 'is-icon' : ''"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :aria-expanded="open"
    aria-haspopup="menu"
    :aria-controls="menuId"
    @click="open ? hide() : openMenu()"
    @keydown="onKeydown"
  >
    <svg v-if="icon" class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden>
      <path :d="icon" />
    </svg>
    <span v-else>{{ label }}</span>
  </button>

  <Teleport v-if="!high" to="body">
    <div v-if="open" :id="menuId" ref="popup" class="g-popup" role="menu" :style="style">
      <template v-for="(item, index) in items" :key="item.key">
        <div v-if="item.separator" class="g-popup-separator" role="separator" />
        <div
          role="menuitem"
          class="g-popup-item"
          :class="{ 'is-active': index === active, 'is-destructive': item.destructive }"
          :aria-disabled="item.disabled || undefined"
          @mouseenter="active = index"
          @click="choose(index)"
        >
          {{ item.label }}
        </div>
      </template>
    </div>
  </Teleport>
</template>
