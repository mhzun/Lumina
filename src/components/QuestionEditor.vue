<script setup lang="ts">
/**
 * 题目编辑器（题库页「新增 / 编辑题目」）：五种题型都能编，答案的选法跟着题型走。
 * 「保存」放在正文里而不是对话框的按钮上：对话框的按钮一点就关，校验没通过时会把没保存的编辑丢掉。
 */
import { ref, watch } from 'vue'
import type { Question, QuestionOption, QuestionType } from '@/types/models'
import { uid } from '@/utils/hash'
import GBtn from '@/components/glass/bridge/GBtn.vue'
import GDialog from '@/components/glass/bridge/GDialog.vue'
import GSelect from '@/components/glass/bridge/GSelect.vue'

const props = defineProps<{ open: boolean; question: Question | null; error?: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; save: [question: Question] }>()

const LETTERS = 'ABCDEFGH'
const JUDGE_OPTIONS: QuestionOption[] = [
  { key: 'T', text: '正确' },
  { key: 'F', text: '错误' },
]

const typeOptions = [
  { value: 'single', label: '单选题' },
  { value: 'multiple', label: '多选题' },
  { value: 'judge', label: '判断题' },
  { value: 'fill', label: '填空题' },
  { value: 'qa', label: '问答题' },
]
const difficultyOptions = [
  { value: '0', label: '不限' },
  { value: '1', label: '简单' },
  { value: '2', label: '中等' },
  { value: '3', label: '困难' },
]

const type = ref<QuestionType>('single')
const stem = ref('')
const options = ref<QuestionOption[]>([])
const answer = ref<string | string[]>('')
const explanation = ref('')
const knowledge = ref('')
const difficulty = ref('0')
const source = ref('')
const localError = ref('')

const isChoice = (): boolean => type.value === 'single' || type.value === 'multiple'

function rekey(): void {
  const keys = new Map<string, string>()
  options.value = options.value.map((option, index) => {
    const key = LETTERS[index]
    keys.set(option.key, key)
    return { key, text: option.text }
  })
  const map = (value: string): string => keys.get(value) ?? value
  answer.value = Array.isArray(answer.value) ? answer.value.map(map) : map(answer.value)
}

/** 换题型：选项与答案按新题型重置。 */
function setType(next: QuestionType): void {
  type.value = next
  localError.value = ''
  if (next === 'single' || next === 'multiple') {
    if (!options.value.length) options.value = [{ key: 'A', text: '' }, { key: 'B', text: '' }]
    answer.value = next === 'multiple' ? [] : ''
  } else if (next === 'judge') {
    options.value = JUDGE_OPTIONS.map((option) => ({ ...option }))
    answer.value = 'T'
  } else {
    options.value = []
    answer.value = ''
  }
}

function isAnswer(key: string): boolean {
  return Array.isArray(answer.value) ? answer.value.includes(key) : answer.value === key
}

function toggleAnswer(key: string): void {
  if (type.value === 'multiple') {
    const current = Array.isArray(answer.value) ? answer.value : []
    answer.value = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
  } else {
    answer.value = key
  }
}

function addOption(): void {
  if (options.value.length >= LETTERS.length) return
  options.value = [...options.value, { key: LETTERS[options.value.length], text: '' }]
}

function removeOption(index: number): void {
  if (options.value.length <= 2) return
  options.value = options.value.filter((_, i) => i !== index)
  rekey()
}

function load(): void {
  const question = props.question
  localError.value = ''
  if (question) {
    type.value = question.type
    stem.value = question.stem
    options.value = (question.options ?? []).map((option) => ({ ...option }))
    answer.value = Array.isArray(question.answer) ? [...question.answer] : question.answer
    explanation.value = question.explanation ?? ''
    knowledge.value = (question.knowledge ?? []).join('，')
    difficulty.value = String(question.difficulty ?? 0)
    source.value = question.source ?? ''
  } else {
    type.value = 'single'
    stem.value = ''
    options.value = [{ key: 'A', text: '' }, { key: 'B', text: '' }]
    answer.value = ''
    explanation.value = ''
    knowledge.value = ''
    difficulty.value = '0'
    source.value = ''
  }
}

watch(() => props.open, (open) => open && load(), { immediate: true })

function save(): void {
  const text = stem.value.trim()
  if (!text) {
    localError.value = '题干不能为空'
    return
  }
  let finalAnswer: string | string[]
  if (isChoice()) {
    if (options.value.length < 2 || options.value.some((option) => !option.text.trim())) {
      localError.value = '选项不能为空'
      return
    }
    const keys = Array.isArray(answer.value) ? answer.value : answer.value ? [answer.value] : []
    if (!keys.length || (type.value === 'single' && keys.length !== 1)) {
      localError.value = type.value === 'single' ? '请选一个正确答案' : '请至少选一个正确答案'
      return
    }
    finalAnswer = type.value === 'multiple' ? [...keys].sort() : keys[0]
  } else if (type.value === 'judge') {
    finalAnswer = answer.value === 'F' ? 'F' : 'T'
  } else {
    const value = String(answer.value).trim()
    if (!value) {
      localError.value = '答案不能为空'
      return
    }
    finalAnswer = value
  }
  localError.value = ''
  const tags = knowledge.value
    .split(/[,，、;；\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
  emit('save', {
    id: props.question?.id ?? uid('q'),
    type: type.value,
    stem: text,
    options: isChoice() || type.value === 'judge' ? options.value.map((option) => ({ key: option.key, text: option.text.trim() })) : undefined,
    answer: finalAnswer,
    explanation: explanation.value.trim() || undefined,
    knowledge: tags.length ? tags : undefined,
    difficulty: difficulty.value === '0' ? undefined : (Number(difficulty.value) as 1 | 2 | 3),
    source: source.value.trim() || undefined,
    assets: props.question?.assets,
  })
}
</script>

<template>
  <GDialog
    :open="open"
    :title="question ? '编辑题目' : '新增题目'"
    :actions="[{ label: '取消', variant: 'quiet' }]"
    width-class="w-[min(40rem,calc(100%-2rem))]"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-3.5">
      <div class="grid gap-3 sm:grid-cols-2">
        <GSelect :model-value="type" :options="typeOptions" label="题型" data-testid="editor-type" @update:model-value="setType($event as QuestionType)" />
        <GSelect v-model="difficulty" :options="difficultyOptions" label="难度" />
      </div>

      <label class="flex flex-col gap-1.5">
        <span class="g-label">题干</span>
        <textarea v-model="stem" class="g-field min-h-24 resize-y" data-testid="editor-stem" />
      </label>

      <div v-if="type === 'single' || type === 'multiple'" class="flex flex-col gap-2">
        <span class="g-label">选项（点字母设为答案）</span>
        <div v-for="(option, index) in options" :key="option.key" class="flex items-center gap-2">
          <button
            type="button"
            class="option-key"
            :class="isAnswer(option.key) ? 'bg-[var(--accent)] text-white' : ''"
            :aria-pressed="isAnswer(option.key)"
            :data-testid="`editor-answer-${option.key}`"
            @click="toggleAnswer(option.key)"
          >
            {{ option.key }}
          </button>
          <input v-model="option.text" class="g-field flex-1" :data-testid="`editor-option-${option.key}`" />
          <GBtn v-if="options.length > 2" size="sm" @click="removeOption(index)">删除</GBtn>
        </div>
        <GBtn v-if="options.length < LETTERS.length" size="sm" class="self-start" @click="addOption">添加选项</GBtn>
      </div>

      <div v-else-if="type === 'judge'" class="flex flex-col gap-2">
        <span class="g-label">答案</span>
        <div class="flex gap-2">
          <GBtn
            v-for="option in JUDGE_OPTIONS"
            :key="option.key"
            :material="answer === option.key ? 'tinted' : 'clear'"
            :class="answer === option.key ? 'bg-[var(--accent)] text-white' : ''"
            :data-testid="`editor-answer-${option.key}`"
            @click="answer = option.key"
          >
            {{ option.key === 'T' ? '√ 正确' : '× 错误' }}
          </GBtn>
        </div>
      </div>

      <label v-else class="flex flex-col gap-1.5">
        <span class="g-label">{{ type === 'fill' ? '答案（多个用 ; 分隔）' : '参考答案' }}</span>
        <input v-if="type === 'fill'" v-model="answer" class="g-field" data-testid="editor-answer" />
        <textarea v-else v-model="answer" class="g-field min-h-20 resize-y" data-testid="editor-answer" />
      </label>

      <label class="flex flex-col gap-1.5">
        <span class="g-label">解析</span>
        <textarea v-model="explanation" class="g-field min-h-16 resize-y" data-testid="editor-explanation" />
      </label>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1.5">
          <span class="g-label">知识点（用逗号分隔）</span>
          <input v-model="knowledge" class="g-field" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="g-label">来源</span>
          <input v-model="source" class="g-field" />
        </label>
      </div>

      <p v-if="error || localError" class="text-body-sm text-[var(--bad)]" data-testid="editor-error">{{ error || localError }}</p>

      <div class="flex justify-end">
        <GBtn material="tinted" class="bg-[var(--accent)] text-white" data-testid="editor-save" @click="save">保存</GBtn>
      </div>
    </div>
  </GDialog>
</template>
