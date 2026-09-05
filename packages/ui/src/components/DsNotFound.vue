<script setup lang="ts">
withDefaults(
  defineProps<{
    code?: string
    title?: string
    description?: string
    linkTo?: string
    linkText?: string
  }>(),
  {
    code: '404',
    title: '页面未找到',
    description: '你访问的页面不存在或已被移动。',
    linkTo: '/',
    linkText: '返回首页',
  },
)
</script>

<template>
  <div class="ds-not-found">
    <p class="ds-not-found__code">{{ code }}</p>
    <h1 class="ds-not-found__title">{{ title }}</h1>
    <p class="ds-not-found__description">{{ description }}</p>
    <RouterLink v-slot="{ navigate }" :to="linkTo" custom>
      <button type="button" class="ds-not-found__action" @click="navigate">{{ linkText }}</button>
    </RouterLink>
  </div>
</template>

<style scoped>
.ds-not-found {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  padding: 48px 20px;
}

.ds-not-found__code {
  font-family: var(--ds-font-mono);
  font-size: clamp(56px, 10vw, 88px);
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.04em;
  color: var(--ds-color-line);
}

.ds-not-found__title {
  font-size: 22px;
}

.ds-not-found__description {
  color: var(--ds-color-text-secondary);
  max-width: 380px;
}

.ds-not-found__action {
  margin-top: 18px;
  padding: 11px 22px;
  border: none;
  border-radius: 10px;
  background-color: var(--ds-color-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s ease;
}

.ds-not-found__action:hover {
  background-color: var(--ds-color-primary-strong);
}
</style>
