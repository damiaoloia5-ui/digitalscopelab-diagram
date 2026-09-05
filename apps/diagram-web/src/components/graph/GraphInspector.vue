<script setup lang="ts">
/**
 * Schema 驱动属性检查器（F2 / ADR-013）：
 * 由 graph/type-config 的字段规格渲染（text/int/select/boolean/list），
 * 三图种共用；所有修改经 store 命令（可撤销）。
 * list 行支持增删与行内编辑（类图属性/方法）。
 */
import { computed, ref, watch } from 'vue'

import { elementKindConfig, graphTypeConfig, type InspectorFieldSpec } from '@/graph/type-config'
import { useGraphEditorContext } from '@/composables/graph-editor-context'

const editor = useGraphEditorContext()
const config = computed(() => graphTypeConfig(editor.diagramType))

const element = computed(() => editor.selectedElement)
const connection = computed(() => editor.selectedConnection)

const elementFields = computed(() => {
  if (element.value === null) return []
  return elementKindConfig(editor.diagramType, element.value.kind)?.fields ?? []
})

/* ---------------- 元素基本字段 ---------------- */

function elementDataValue(key: string): unknown {
  return element.value?.data[key]
}

function setElementField(key: string, value: unknown): void {
  if (element.value === null) return
  editor.updateElementData(element.value.id, { [key]: value })
}

/* ---------------- 列表字段（类图属性/方法） ---------------- */

interface EditableRow {
  rowId: string
  values: Record<string, string | boolean>
}

const listStates = ref<Record<string, EditableRow[]>>({})

watch(
  () => [element.value?.id, element.value?.data],
  () => rebuildListStates(),
  { immediate: true, deep: true },
)

function rebuildListStates(): void {
  const next: Record<string, EditableRow[]> = {}
  for (const field of elementFields.value) {
    if (field.type !== 'list') continue
    const rows = (element.value?.data[field.key] ?? []) as Array<Record<string, unknown>>
    next[field.key] = rows.map((row, index) => {
      const values: Record<string, string | boolean> = {}
      for (const column of field.columns) {
        if (column.type === 'boolean') values[column.key] = row[column.key] === true
        else if (column.key === 'parametersText') {
          const parameters = (row.parameters ?? []) as Array<{ name: string; type?: string }>
          values[column.key] = parameters
            .map((parameter) =>
              parameter.type ? `${parameter.type} ${parameter.name}` : parameter.name,
            )
            .join(', ')
        } else {
          const raw = row[column.key]
          values[column.key] = raw === undefined || raw === null ? '' : String(raw)
        }
      }
      return { rowId: (row.id as string) ?? `row-${index}`, values }
    })
  }
  listStates.value = next
}

function commitList(field: InspectorFieldSpec & { type: 'list' }): void {
  if (element.value === null) return
  const rows = listStates.value[field.key] ?? []
  const dataRows = rows.map((row, index) => {
    const record: Record<string, unknown> = {
      id: row.rowId === '' ? `row-${index}-${Date.now()}` : row.rowId,
    }
    for (const column of field.columns) {
      if (column.key === 'parametersText') {
        record.parameters = parseParameters(String(row.values.parametersText ?? ''))
        continue
      }
      const value = row.values[column.key]
      if (column.type === 'boolean') record[column.key] = value === true
      else record[column.key] = value
    }
    return record
  })
  editor.updateElementData(element.value.id, { [field.key]: dataRows })
}

function parseParameters(text: string): Array<Record<string, unknown>> {
  return text
    .split(',')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .map((segment, index) => {
      const match = /^([\w$<>[\]]+)\s+([\w$]+)$/.exec(segment)
      if (match === null) return { id: `p-${index}`, name: segment }
      return { id: `p-${index}`, name: match[2], type: match[1] }
    })
}

interface EditableRowRef {
  rowId: string
  values: Record<string, string | boolean>
}

function eventValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLSelectElement).value
}

function eventChecked(event: Event): boolean {
  return (event.target as HTMLInputElement).checked
}

function setRowValue(
  field: InspectorFieldSpec & { type: 'list' },
  row: EditableRowRef,
  columnKey: string,
  value: string | boolean,
): void {
  row.values[columnKey] = value
  commitList(field)
}

function addListRow(field: InspectorFieldSpec & { type: 'list' }): void {
  if (element.value === null) return
  const current = (element.value.data[field.key] ?? []) as Array<Record<string, unknown>>
  const newRow = field.newRow()
  editor.updateElementData(element.value.id, { [field.key]: [...current, newRow] })
}

function removeListRow(field: InspectorFieldSpec & { type: 'list' }, rowId: string): void {
  if (element.value === null) return
  const current = ((element.value.data[field.key] ?? []) as Array<Record<string, unknown>>).filter(
    (row) => row.id !== rowId,
  )
  editor.updateElementData(element.value.id, { [field.key]: current })
}

/* ---------------- 连线字段 ---------------- */

function connectionDataValue(key: string): unknown {
  return connection.value?.data[key]
}

function setConnectionField(key: string, value: unknown): void {
  if (connection.value === null) return
  editor.updateConnectionData(connection.value.id, { [key]: value })
}

function connectionKindLabel(kind: string): string {
  return config.value.connectionKinds.find((entry) => entry.kind === kind)?.label ?? kind
}

/** 时序消息上移/下移（order 重排） */
function moveMessage(delta: -1 | 1): void {
  const current = connection.value
  if (current === null || editor.diagramType !== 'UML_SEQUENCE') return
  const order = typeof current.data.order === 'number' ? current.data.order : 0
  const swapped = editor.connections.find(
    (candidate) =>
      candidate.id !== current.id &&
      (typeof candidate.data.order === 'number' ? candidate.data.order : 0) === order + delta,
  )
  if (swapped === undefined) {
    // 无交换对象时单侧移动（保持非负、去重后的间隙）
    editor.updateConnectionData(current.id, { order: Math.max(0, order + delta) })
    return
  }
  editor.updateConnectionData(swapped.id, { order })
  editor.updateConnectionData(current.id, { order: order + delta })
}

function deleteSelected(): void {
  editor.removeSelected()
}
</script>

<template>
  <aside class="inspector">
    <template v-if="element !== null">
      <h3 class="inspector-title">
        {{ config.elementKinds.find((entry) => entry.kind === element?.kind)?.label ?? '元素' }}
      </h3>

      <label
        v-for="field in elementFields.filter((f) => f.type !== 'list')"
        :key="field.key"
        class="field"
      >
        <span class="field-label">{{ field.label }}</span>
        <select
          v-if="field.type === 'select'"
          :value="String(elementDataValue(field.key) ?? '')"
          @change="setElementField(field.key, eventValue($event))"
        >
          <option v-for="option in field.options" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <input
          v-else-if="field.type === 'boolean'"
          type="checkbox"
          :checked="elementDataValue(field.key) === true"
          @change="setElementField(field.key, eventChecked($event))"
        />
        <input
          v-else
          type="text"
          :value="String(elementDataValue(field.key) ?? '')"
          :placeholder="'placeholder' in field ? field.placeholder : ''"
          @change="setElementField(field.key, eventValue($event))"
        />
      </label>

      <section
        v-for="field in elementFields.filter((f) => f.type === 'list')"
        :key="field.key"
        class="list-section"
      >
        <h4 class="list-title">{{ field.label }}（{{ (listStates[field.key] ?? []).length }}）</h4>
        <div v-for="row in listStates[field.key] ?? []" :key="row.rowId" class="list-row">
          <div class="list-row-fields">
            <label v-for="column in field.columns" :key="column.key" class="row-field">
              <span class="row-field-label">{{ column.label }}</span>
              <select
                v-if="column.type === 'select'"
                :value="String(row.values[column.key] ?? '')"
                @change="setRowValue(field, row, column.key, eventValue($event))"
              >
                <option v-for="option in column.options" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
              <input
                v-else-if="column.type === 'boolean'"
                type="checkbox"
                :checked="row.values[column.key] === true"
                @change="setRowValue(field, row, column.key, eventChecked($event))"
              />
              <input
                v-else
                type="text"
                :value="String(row.values[column.key] ?? '')"
                @change="setRowValue(field, row, column.key, eventValue($event))"
              />
            </label>
          </div>
          <button type="button" class="row-remove" @click="removeListRow(field, row.rowId)">
            删除
          </button>
        </div>
        <button type="button" class="row-add" @click="addListRow(field)">
          {{ field.addLabel }}
        </button>
      </section>

      <button type="button" class="danger" @click="deleteSelected">删除元素（含连线）</button>
    </template>

    <template v-else-if="connection !== null">
      <h3 class="inspector-title">连线 · {{ connectionKindLabel(connection.kind) }}</h3>
      <label v-for="field in config.connectionFields" :key="field.key" class="field">
        <span class="field-label">{{ field.label }}</span>
        <select
          v-if="field.type === 'select'"
          :value="String(connectionDataValue(field.key) ?? '')"
          @change="setConnectionField(field.key, eventValue($event))"
        >
          <option v-for="option in field.options" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <input
          v-else-if="field.type === 'boolean'"
          type="checkbox"
          :checked="connectionDataValue(field.key) === true"
          @change="setConnectionField(field.key, eventChecked($event))"
        />
        <input
          v-else-if="field.type === 'int'"
          type="number"
          :min="'min' in field ? field.min : undefined"
          :value="Number(connectionDataValue(field.key) ?? 0)"
          @change="setConnectionField(field.key, Number(eventValue($event)))"
        />
        <input
          v-else
          type="text"
          :value="String(connectionDataValue(field.key) ?? '')"
          :placeholder="'placeholder' in field ? field.placeholder : ''"
          @change="setConnectionField(field.key, eventValue($event))"
        />
      </label>

      <div v-if="editor.diagramType === 'UML_SEQUENCE'" class="order-controls">
        <button type="button" @click="moveMessage(-1)">上移</button>
        <button type="button" @click="moveMessage(1)">下移</button>
      </div>

      <button type="button" class="danger" @click="deleteSelected">删除连线</button>
    </template>

    <p v-else class="empty-hint">选中画布中的元素或连线查看属性</p>
  </aside>
</template>

<style scoped>
.inspector {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  overflow-y: auto;
  height: 100%;
}
.inspector-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ds-text, #1e293b);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-label,
.row-field-label {
  font-size: 12px;
  color: var(--ds-text-muted, #64748b);
}
.field input[type='text'],
.field input[type='number'],
.field select,
.row-field input[type='text'],
.row-field select {
  padding: 6px 8px;
  border: 1px solid var(--ds-border, #cbd5e1);
  border-radius: 6px;
  font-size: 13px;
  background: var(--ds-bg, #fff);
  color: var(--ds-text, #1e293b);
}
.list-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--ds-border, #e2e8f0);
  padding-top: 10px;
}
.list-title {
  margin: 0;
  font-size: 12px;
  color: var(--ds-text-muted, #64748b);
  font-weight: 600;
}
.list-row {
  border: 1px solid var(--ds-border, #e2e8f0);
  border-radius: 8px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.list-row-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 8px;
}
.row-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row-remove {
  align-self: flex-end;
  font-size: 12px;
  color: var(--ds-danger, #b91c1c);
  background: none;
  border: none;
  cursor: pointer;
}
.row-add {
  font-size: 12px;
  color: var(--ds-primary, #2563eb);
  background: none;
  border: 1px dashed var(--ds-border, #cbd5e1);
  border-radius: 6px;
  padding: 6px;
  cursor: pointer;
}
.order-controls {
  display: flex;
  gap: 8px;
}
.order-controls button,
.danger {
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--ds-border, #cbd5e1);
  background: var(--ds-bg, #fff);
  cursor: pointer;
}
.danger {
  color: var(--ds-danger, #b91c1c);
}
.empty-hint {
  font-size: 13px;
  color: var(--ds-text-muted, #94a3b8);
}
</style>
