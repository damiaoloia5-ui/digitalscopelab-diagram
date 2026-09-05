<script setup lang="ts">
withDefaults(
  defineProps<{
    modelValue: string
    label?: string
    type?: 'text' | 'password' | 'tel' | 'email'
    placeholder?: string
    error?: string
    maxlength?: number
    disabled?: boolean
    autocomplete?: string
  }>(),
  {
    label: undefined,
    type: 'text',
    placeholder: undefined,
    error: undefined,
    maxlength: undefined,
    disabled: false,
    autocomplete: undefined,
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <label class="ds-input" :class="{ 'ds-input--error': error !== undefined }">
    <span v-if="label" class="ds-input__label">{{ label }}</span>
    <input
      class="ds-input__control"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      :autocomplete="autocomplete"
      :aria-invalid="error !== undefined || undefined"
      @input="onInput"
    />
    <span v-if="error" class="ds-input__error" role="alert">{{ error }}</span>
  </label>
</template>

<style scoped>
.ds-input {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ds-input__label {
  font-size: 13px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
}

.ds-input__control {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background-color: var(--ds-color-surface);
  color: var(--ds-color-text);
  font-size: 14px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.ds-input__control::placeholder {
  color: var(--ds-color-text-muted);
}

.ds-input__control:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 3px var(--ds-color-primary-soft);
}

.ds-input__control:disabled {
  background-color: var(--ds-color-canvas);
  cursor: not-allowed;
}

.ds-input--error .ds-input__control {
  border-color: #d92d20;
}

.ds-input--error .ds-input__control:focus {
  box-shadow: 0 0 0 3px rgba(217, 45, 32, 0.12);
}

.ds-input__error {
  font-size: 12.5px;
  color: #b42318;
  line-height: 1.5;
}
</style>
