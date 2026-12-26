<script setup lang="ts">
defineProps<{ modelValue: number }>()
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()
</script>

<template>
  <div class="inline-flex items-center" role="group" aria-label="星级标记">
    <button
      v-for="n in 3"
      :key="n"
      type="button"
      class="px-0.5 text-lg leading-none transition-colors"
      :class="n <= modelValue ? 'text-amber-400' : 'text-[var(--ink-faint)] hover:text-amber-300'"
      :aria-label="`${n} 星`"
      :aria-pressed="n === modelValue"
      :data-testid="`star-${n}`"
      @click="emit('update:modelValue', n === modelValue ? 0 : n)"
    >
      ★
    </button>
  </div>
</template>
