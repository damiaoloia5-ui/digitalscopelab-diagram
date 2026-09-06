<script setup lang="ts">
import { computed } from 'vue'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'glass'
type ButtonSize = 'md' | 'sm'

const props = withDefaults(
  defineProps<{
    variant?: ButtonVariant
    size?: ButtonSize
    type?: 'button' | 'submit'
    href?: string
    external?: boolean
    disabled?: boolean
    /** 应用内路由跳转（RouterLink）；传入后渲染为可导航按钮 */
    to?: string
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    href: undefined,
    external: false,
    disabled: false,
    to: undefined,
  },
)

const rootElement = computed(() => (props.href !== undefined ? 'a' : 'button'))

const linkProps = computed(() => {
  if (props.href === undefined) return {}
  if (!props.external) return { href: props.href }
  return { href: props.href, target: '_blank', rel: 'noopener noreferrer' }
})
</script>

<template>
  <RouterLink v-if="to !== undefined" v-slot="{ navigate }" :to="to" custom>
    <button
      type="button"
      class="ds-button"
      :class="[`ds-button--${variant}`, `ds-button--${size}`]"
      :disabled="disabled"
      :aria-disabled="disabled || undefined"
      @click="navigate"
    >
      <slot />
    </button>
  </RouterLink>
  <component
    :is="rootElement"
    v-else
    class="ds-button"
    :class="[`ds-button--${variant}`, `ds-button--${size}`]"
    :type="href === undefined ? type : undefined"
    :disabled="href === undefined && disabled"
    :aria-disabled="disabled || undefined"
    v-bind="linkProps"
  >
    <slot />
  </component>
</template>

<style scoped>
.ds-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-weight: 600;
  font-size: 14px;
  line-height: 1;
  letter-spacing: -0.005em;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease,
    transform 0.08s ease,
    box-shadow 0.18s ease;
}

.ds-button--md {
  padding: 11px 20px;
}

.ds-button--sm {
  padding: 8px 13px;
  border-radius: 8px;
  font-size: 13px;
}

.ds-button:active:not(:disabled) {
  transform: translateY(1px);
}

.ds-button:disabled,
.ds-button[aria-disabled='true'] {
  opacity: 0.55;
  pointer-events: none;
}

.ds-button--primary {
  background-color: var(--ds-color-primary);
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.18),
    var(--ds-shadow-sm);
}

.ds-button--primary:hover {
  background-color: var(--ds-color-primary-strong);
}

.ds-button--secondary {
  background-color: var(--ds-color-surface);
  border-color: var(--ds-color-line);
  color: var(--ds-color-text);
  box-shadow: var(--ds-shadow-sm);
}

.ds-button--secondary:hover {
  border-color: color-mix(in srgb, var(--ds-color-primary) 40%, var(--ds-color-line));
  color: var(--ds-color-primary-strong);
}

.ds-button--ghost {
  background-color: transparent;
  color: var(--ds-color-text-secondary);
}

.ds-button--ghost:hover {
  background-color: var(--ds-color-canvas);
  color: var(--ds-color-text);
}

/* 用于深色区域上的次级操作 */
.ds-button--glass {
  background-color: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.16);
  color: #fff;
}

.ds-button--glass:hover {
  background-color: rgba(255, 255, 255, 0.14);
}
</style>
