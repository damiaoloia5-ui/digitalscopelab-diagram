<script setup lang="ts">
import type { ToolbarActionId } from '../authoring/markdown-actions'
import { TOOLBAR_LABEL, TOOLBAR_LAYOUT, TOOLBAR_TITLE } from '../authoring/markdown-actions'

/**
 * Markdown 工具栏（编辑区上方小图标条）：
 * 只负责发动作 id，补丁生成与 CodeMirror dispatch 在 MarkdownEditor 内完成。
 */

defineEmits<{ action: [id: ToolbarActionId] }>()
</script>

<template>
  <div class="pe-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
    <span v-for="(group, groupIndex) in TOOLBAR_LAYOUT" :key="groupIndex" class="pe-toolbar__group">
      <button
        v-for="action in group"
        :key="action"
        type="button"
        class="pe-toolbar__btn"
        :title="TOOLBAR_TITLE[action]"
        @click="$emit('action', action)"
      >
        {{ TOOLBAR_LABEL[action] }}
      </button>
    </span>
  </div>
</template>
