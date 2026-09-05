<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    /** 点击遮罩是否关闭 */
    closeOnOverlay?: boolean
    width?: number
  }>(),
  {
    closeOnOverlay: true,
    width: 420,
  },
)

const emit = defineEmits<{ close: [] }>()

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  },
)

onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="ds-dialog">
      <div v-if="open" class="ds-dialog" role="dialog" aria-modal="true" :aria-label="title">
        <div
          class="ds-dialog__overlay"
          aria-hidden="true"
          @click="closeOnOverlay && emit('close')"
        ></div>
        <div
          class="ds-dialog__panel"
          :style="{ width: `${width}px`, maxWidth: 'calc(100vw - 32px)' }"
        >
          <header class="ds-dialog__header">
            <h2 class="ds-dialog__title">{{ title }}</h2>
            <button type="button" class="ds-dialog__close" aria-label="关闭" @click="emit('close')">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path
                  d="M2 2l10 10M12 2L2 12"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </header>
          <div class="ds-dialog__body">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ds-dialog {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.ds-dialog__overlay {
  position: absolute;
  inset: 0;
  background-color: rgba(10, 15, 28, 0.48);
  backdrop-filter: blur(3px);
}

.ds-dialog__panel {
  position: relative;
  background-color: var(--ds-color-surface);
  border-radius: var(--ds-radius-lg);
  box-shadow: 0 24px 64px -16px rgba(10, 15, 28, 0.35);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 48px);
}

.ds-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 0;
}

.ds-dialog__title {
  font-size: 16px;
}

.ds-dialog__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background-color: transparent;
  color: var(--ds-color-text-muted);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.ds-dialog__close:hover {
  background-color: var(--ds-color-canvas);
  color: var(--ds-color-text);
}

.ds-dialog__body {
  padding: 16px 20px 20px;
  overflow-y: auto;
}

.ds-dialog-enter-active,
.ds-dialog-leave-active {
  transition: opacity 0.18s ease;
}

.ds-dialog-enter-active .ds-dialog__panel,
.ds-dialog-leave-active .ds-dialog__panel {
  transition:
    transform 0.18s ease,
    opacity 0.18s ease;
}

.ds-dialog-enter-from,
.ds-dialog-leave-to {
  opacity: 0;
}

.ds-dialog-enter-from .ds-dialog__panel,
.ds-dialog-leave-to .ds-dialog__panel {
  transform: translateY(8px) scale(0.98);
  opacity: 0;
}
</style>
