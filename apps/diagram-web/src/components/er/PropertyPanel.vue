<script setup lang="ts">
import { reactive, watch } from 'vue'

import {
  addFieldCommand,
  createFieldId,
  createRemoveFieldCascadeCommand,
  removeNodeCommand,
  setEntityCommentCommand,
  setEntityNameCommand,
  updateFieldCommand,
  type ErFieldData,
} from '@digitalscopelab/diagram-core'

import { DsButton, DsInput } from '@digitalscopelab/ui'

import { useEditorStore } from '@/stores/editor'

/**
 * 属性面板：编辑选中实体（名称/注释/字段增删改/约束切换）。
 * 所有修改经命令栈提交（可撤销）；删除字段级联清理关系边。
 */

const editor = useEditorStore()

const form = reactive({ name: '', comment: '' })

watch(
  () => editor.selectedNodeId,
  () => {
    form.name = editor.selectedNode?.data.name ?? ''
    form.comment = editor.selectedNode?.data.comment ?? ''
  },
  { immediate: true },
)

function commitName(): void {
  const node = editor.selectedNode
  if (node === null) return
  const next = form.name.trim()
  if (next.length === 0 || next === node.data.name) return
  editor.applyCommand(setEntityNameCommand(node.id, node.data.name, next))
}

function commitComment(): void {
  const node = editor.selectedNode
  if (node === null) return
  const next = form.comment.trim()
  const previous = node.data.comment
  if (next === previous || (next.length === 0 && previous === undefined)) return
  editor.applyCommand(
    setEntityCommentCommand(node.id, previous, next.length > 0 ? next : undefined),
  )
}

function commitField(field: ErFieldData, patch: Partial<ErFieldData>): void {
  const node = editor.selectedNode
  const document = editor.document
  if (node === null || document === null) return
  const current = node.data.fields.find((item) => item.id === field.id)
  if (current === undefined) return
  const next = { ...current, ...patch }
  if (JSON.stringify(next) === JSON.stringify(current)) return
  editor.applyCommand(updateFieldCommand(node.id, field.id, current, next))
}

function addField(): void {
  const node = editor.selectedNode
  if (node === null) return
  let index = node.data.fields.length + 1
  let fieldId = createFieldId(node.id, `field_${index}`)
  const existing = new Set(node.data.fields.map((field) => field.id))
  while (existing.has(fieldId)) {
    index += 1
    fieldId = createFieldId(node.id, `field_${index}`)
  }
  editor.applyCommand(
    addFieldCommand(node.id, {
      id: fieldId,
      name: `field_${index}`,
      type: 'VARCHAR(255)',
      nullable: true,
      primaryKey: false,
      unique: false,
      autoIncrement: false,
    }),
  )
}

function removeField(field: ErFieldData): void {
  const node = editor.selectedNode
  const document = editor.document
  if (node === null || document === null) return
  editor.applyCommand(createRemoveFieldCascadeCommand(document, node.id, field.id))
}

function removeEntity(): void {
  const node = editor.selectedNode
  const document = editor.document
  if (node === null || document === null) return
  const edges = document.edges.filter(
    (edge) => edge.source.nodeId === node.id || edge.target.nodeId === node.id,
  )
  editor.applyCommand(removeNodeCommand(node, edges))
  editor.selectNode(null)
}
</script>

<template>
  <aside v-if="editor.selectedNode !== null" class="props">
    <header class="props__head">
      <h2 class="props__title">实体属性</h2>
      <button
        type="button"
        class="props__close"
        aria-label="关闭属性面板"
        @click="editor.selectNode(null)"
      >
        ×
      </button>
    </header>

    <div class="props__body">
      <DsInput v-model="form.name" label="表名" :maxlength="64" @change="commitName" />

      <div class="props__field">
        <span class="props__label">注释</span>
        <input
          v-model="form.comment"
          class="props__input"
          type="text"
          placeholder="表的业务含义"
          maxlength="200"
          @change="commitComment"
        />
      </div>

      <div class="props__section-head">
        <span class="props__label">字段（{{ editor.selectedNode.data.fields.length }}）</span>
        <DsButton variant="secondary" size="sm" @click="addField">+ 字段</DsButton>
      </div>

      <ul class="props__fields">
        <li
          v-for="field in editor.selectedNode.data.fields"
          :key="field.id"
          class="props__field-row"
        >
          <div class="props__field-main">
            <input
              class="props__input props__input--name"
              type="text"
              :value="field.name"
              maxlength="64"
              @change="
                commitField(field, { name: ($event.target as HTMLInputElement).value.trim() })
              "
            />
            <input
              class="props__input props__input--type"
              type="text"
              :value="field.type"
              maxlength="64"
              @change="
                commitField(field, { type: ($event.target as HTMLInputElement).value.trim() })
              "
            />
          </div>
          <div class="props__field-flags">
            <label class="props__flag" title="主键">
              <input
                type="checkbox"
                :checked="field.primaryKey"
                @change="
                  commitField(field, {
                    primaryKey: ($event.target as HTMLInputElement).checked,
                    nullable: false,
                  })
                "
              />PK
            </label>
            <label class="props__flag" title="唯一">
              <input
                type="checkbox"
                :checked="field.unique"
                @change="
                  commitField(field, { unique: ($event.target as HTMLInputElement).checked })
                "
              />UQ
            </label>
            <label class="props__flag" title="可空">
              <input
                type="checkbox"
                :checked="field.nullable"
                :disabled="field.primaryKey"
                @change="
                  commitField(field, { nullable: ($event.target as HTMLInputElement).checked })
                "
              />NULL
            </label>
            <button
              type="button"
              class="props__field-remove"
              title="删除字段（连带关系）"
              @click="removeField(field)"
            >
              删除
            </button>
          </div>
        </li>
      </ul>

      <div class="props__danger">
        <DsButton variant="ghost" size="sm" @click="removeEntity">删除整个实体</DsButton>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.props {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 300px;
  max-height: calc(100% - 24px);
  display: flex;
  flex-direction: column;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  box-shadow: var(--ds-shadow-md);
  z-index: 50;
  overflow: hidden;
}

.props__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 8px;
}

.props__title {
  font-size: 13.5px;
}

.props__close {
  border: none;
  background: none;
  font-size: 16px;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.props__body {
  padding: 4px 14px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.props__label {
  font-size: 13px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
}

.props__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.props__input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  font-size: 13px;
  color: var(--ds-color-text);
  background-color: var(--ds-color-surface);
}

.props__input:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 3px var(--ds-color-primary-soft);
}

.props__input--type {
  font-family: var(--ds-font-mono);
  font-size: 12px;
}

.props__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.props__fields {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.props__field-row {
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.props__field-main {
  display: flex;
  gap: 6px;
}

.props__input--name {
  flex: 1;
}

.props__input--type {
  flex: 1;
}

.props__field-flags {
  display: flex;
  align-items: center;
  gap: 10px;
}

.props__flag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-family: var(--ds-font-mono);
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.props__field-remove {
  margin-left: auto;
  border: none;
  background: none;
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.props__field-remove:hover {
  color: #b42318;
}

.props__danger {
  border-top: 1px solid var(--ds-color-line);
  padding-top: 10px;
}
</style>
