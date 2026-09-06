<script setup lang="ts">
import { reactive, watch } from 'vue'

import {
  addFieldCommand,
  createFieldId,
  createRemoveFieldCascadeCommand,
  removeEntitySnapshotCommand,
  setEntityCommentCommand,
  setEntityNameCommand,
  setEntityWeakCommand,
  updateFieldCommand,
  type ErFieldSemantics,
} from '@digitalscopelab/diagram-core'

import { DsButton, DsInput } from '@digitalscopelab/ui'

import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/locales'

/**
 * 属性面板（R5：v2 语义模型编辑）。
 * 实体名/注释/弱实体（Chen）；字段增删改与约束切换；删除实体（快照式）。
 * 所有修改经命令栈（可撤销）。
 */

const editor = useEditorStore()
const { t } = useI18n()

const form = reactive({ name: '', comment: '' })

watch(
  () => editor.selectedEntity?.id,
  () => {
    form.name = editor.selectedEntity?.name ?? ''
    form.comment = editor.selectedEntity?.comment ?? ''
  },
  { immediate: true },
)

function commitName(): void {
  const entity = editor.selectedEntity
  if (entity === null) return
  const next = form.name.trim()
  if (next.length === 0 || next === entity.name) return
  editor.applyCommand(setEntityNameCommand(entity.id, entity.name, next))
}

function commitComment(): void {
  const entity = editor.selectedEntity
  if (entity === null) return
  const next = form.comment.trim()
  const previous = entity.comment
  if (next === previous || (next.length === 0 && previous === undefined)) return
  editor.applyCommand(
    setEntityCommentCommand(entity.id, previous, next.length > 0 ? next : undefined),
  )
}

function toggleWeak(): void {
  const entity = editor.selectedEntity
  if (entity === null) return
  editor.applyCommand(setEntityWeakCommand(entity.id, entity.weak, !entity.weak))
}

function commitField(field: ErFieldSemantics, patch: Partial<ErFieldSemantics>): void {
  const entity = editor.selectedEntity
  const document = editor.document
  if (entity === null || document === null) return
  const current = entity.fields.find((item) => item.id === field.id)
  if (current === undefined) return
  const next = { ...current, ...patch }
  if (JSON.stringify(next) === JSON.stringify(current)) return
  editor.applyCommand(updateFieldCommand(entity.id, field.id, current, next))
}

function addField(): void {
  const entity = editor.selectedEntity
  if (entity === null) return
  let index = entity.fields.length + 1
  let fieldId = createFieldId(entity.id, `field_${index}`)
  const existing = new Set(entity.fields.map((field) => field.id))
  while (existing.has(fieldId)) {
    index += 1
    fieldId = createFieldId(entity.id, `field_${index}`)
  }
  editor.applyCommand(
    addFieldCommand(entity.id, {
      id: fieldId,
      name: `field_${index}`,
      type: 'VARCHAR(255)',
      nullable: true,
      primaryKey: false,
      unique: false,
      autoIncrement: false,
      attributeKind: 'normal',
    }),
  )
}

function removeField(field: ErFieldSemantics): void {
  const entity = editor.selectedEntity
  const document = editor.document
  if (entity === null || document === null) return
  editor.applyCommand(createRemoveFieldCascadeCommand(document, entity.id, field.id))
}

function removeEntity(): void {
  const entity = editor.selectedEntity
  const document = editor.document
  if (entity === null || document === null) return
  const relations = document.semantic.relations.filter(
    (relation) => relation.sourceEntityId === entity.id || relation.targetEntityId === entity.id,
  )
  editor.applyCommand(removeEntitySnapshotCommand(entity, relations))
  editor.selectNode(null)
}
</script>

<template>
  <aside v-if="editor.selectedEntity !== null" class="props">
    <header class="props__head">
      <h2 class="props__title">{{ t.graphType['er.entityProperties'] }}</h2>
      <button
        type="button"
        class="props__close"
        :aria-label="t.editor.closeProperties"
        @click="editor.selectNode(null)"
      >
        ×
      </button>
    </header>

    <div class="props__body">
      <DsInput
        v-model="form.name"
        :label="t.graphType['er.tableName']"
        :maxlength="64"
        @change="commitName"
      />

      <div class="props__field">
        <span class="props__label">{{ t.graphType['er.comment'] }}</span>
        <input
          v-model="form.comment"
          class="props__input"
          type="text"
          :placeholder="t.graphType['er.commentPlaceholder']"
          maxlength="200"
          @change="commitComment"
        />
      </div>

      <div class="props__field props__field--row">
        <span class="props__label">{{ t.graphType['er.weakEntity'] }}</span>
        <label class="props__switch">
          <input type="checkbox" :checked="editor.selectedEntity.weak" @change="toggleWeak" />
          <span>{{ editor.selectedEntity.weak ? t.common.yes : t.common.no }}</span>
        </label>
      </div>

      <div class="props__section-head">
        <span class="props__label">{{
          t.graphType['er.fieldsCount'].replace(
            '{count}',
            String(editor.selectedEntity.fields.length),
          )
        }}</span>
        <DsButton variant="secondary" size="sm" @click="addField">
          {{ t.graphType['er.addField'] }}
        </DsButton>
      </div>

      <ul class="props__fields">
        <li v-for="field in editor.selectedEntity.fields" :key="field.id" class="props__field-row">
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
            <label class="props__flag" :title="t.graphType['er.primaryKey']">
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
            <label class="props__flag" :title="t.graphType['er.unique']">
              <input
                type="checkbox"
                :checked="field.unique"
                @change="
                  commitField(field, { unique: ($event.target as HTMLInputElement).checked })
                "
              />UQ
            </label>
            <label class="props__flag" :title="t.graphType['er.nullable']">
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
              :title="t.graphType['er.removeField']"
              @click="removeField(field)"
            >
              {{ t.common.delete }}
            </button>
          </div>
        </li>
      </ul>

      <div class="props__danger">
        <DsButton variant="ghost" size="sm" @click="removeEntity">
          {{ t.graphType['er.removeEntity'] }}
        </DsButton>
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

.props__field--row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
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

.props__switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  cursor: pointer;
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

.props__field-main > :first-child {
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
