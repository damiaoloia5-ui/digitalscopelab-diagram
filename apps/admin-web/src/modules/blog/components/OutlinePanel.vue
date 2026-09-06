<script setup lang="ts">
import type { Outline, OutlineNode } from '../authoring/outline'
import { outlineIndent } from '../authoring/outline'

/**
 * 大纲侧板（Split 模式可折叠）：
 * H1-H4 实时树 + 结构警告（H1>1 / 跳级）；点击 → 编辑器光标跳转 + 预览滚锚。
 */

defineProps<{ outline: Outline }>()
const emit = defineEmits<{ select: [node: OutlineNode] }>()
</script>

<template>
  <div class="pe-outline">
    <p class="au-section-label">outline</p>

    <nav aria-label="文档大纲">
      <p v-if="outline.nodes.length === 0" class="pe-outline__empty">
        暂无标题。用 ## 起二级标题组织长文。
      </p>
      <button
        v-for="node in outline.nodes"
        :key="`${node.line}-${node.text}`"
        type="button"
        class="pe-outline__node"
        :class="{ 'pe-outline__node--h1': node.level === 1 }"
        :style="{ paddingLeft: `${8 + outlineIndent(node.level)}px` }"
        :title="node.text"
        @click="emit('select', node)"
      >
        {{ node.text }}
      </button>
    </nav>

    <div v-if="outline.warnings.length > 0" class="pe-outline__warnings">
      <p class="au-section-label">structure</p>
      <p v-for="(warning, index) in outline.warnings" :key="index" class="pe-outline__warning">
        {{ warning.detail }}
      </p>
    </div>
  </div>
</template>
