<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 标记尺寸（正方形边长，单位 px） */
    size?: number
    /** 是否显示文字标识 */
    showText?: boolean
    /** 文字标识，默认 DigitalScopeLab */
    text?: string
    /** 深色背景版本 */
    inverted?: boolean
  }>(),
  {
    size: 26,
    showText: true,
    text: 'DigitalScopeLab',
    inverted: false,
  },
)
</script>

<template>
  <span class="ds-logo" :class="{ 'ds-logo--inverted': inverted }">
    <!-- 取景标记：外环 + 十字刻度 + 中心点，呼应 Scope 主题 -->
    <svg
      class="ds-logo__mark"
      :width="size"
      :height="size"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="10" stroke="currentColor" stroke-width="2" />
      <path
        d="M16 2.5v4M16 25.5v4M2.5 16h4M25.5 16h4"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        opacity="0.55"
      />
      <path d="M16 10a6 6 0 0 1 6 6" stroke="#2fb3a0" stroke-width="2" stroke-linecap="round" />
      <circle cx="16" cy="16" r="2.4" fill="currentColor" />
    </svg>
    <span v-if="showText" class="ds-logo__text">{{ text }}</span>
  </span>
</template>

<style scoped>
.ds-logo {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: var(--ds-color-primary);
}

.ds-logo--inverted {
  color: #fff;
}

.ds-logo__mark {
  flex: none;
}

.ds-logo__text {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ds-color-text);
}

.ds-logo--inverted .ds-logo__text {
  color: #fff;
}
</style>
