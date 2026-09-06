<script setup lang="ts">
/**
 * 时序图检查器（C3）：参与者/消息/激活条/组合片段 四类对象编辑。
 * 全部经 sequence 命令（可撤销）。
 */
import { computed } from 'vue'

import { useSequenceEditorStore } from '@/stores/sequence-editor'
import { useI18n } from '@/locales'

const editor = useSequenceEditorStore()
const { t } = useI18n()

/** 种类/消息/片段选项（graphType.sequence.* 词条） */
const participantKindOptions = computed(() => [
  { value: 'participant', label: t.value.graphType['sequence.kind.participant'] },
  { value: 'actor', label: t.value.graphType['sequence.kind.actor'] },
])
const messageKindOptions = computed(() => [
  { value: 'message', label: t.value.graphType['sequence.kind.message'] },
  { value: 'return', label: t.value.graphType['sequence.kind.return'] },
  { value: 'self-message', label: t.value.graphType['sequence.kind.self-message'] },
])
const fragmentTypeOptions = computed(() => [
  { value: 'alt', label: t.value.graphType['sequence.fragment.alt'] },
  { value: 'opt', label: t.value.graphType['sequence.fragment.opt'] },
  { value: 'loop', label: t.value.graphType['sequence.fragment.loop'] },
])

const participantOptions = computed(() =>
  editor.participants.map((participant) => ({
    value: participant.id,
    label: participant.name,
  })),
)

function eventValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLSelectElement).value
}

function eventNumber(event: Event): number {
  return Number(eventValue(event))
}

function participantKindOf(event: Event): 'actor' | 'participant' {
  return eventValue(event) === 'actor' ? 'actor' : 'participant'
}

function messageKindOf(event: Event): 'message' | 'return' | 'self-message' {
  const value = eventValue(event)
  return value === 'return' || value === 'self-message' ? value : 'message'
}

function fragmentTypeOf(event: Event): 'alt' | 'opt' | 'loop' {
  const value = eventValue(event)
  return value === 'alt' || value === 'loop' ? value : 'opt'
}
</script>

<template>
  <aside class="inspector">
    <!-- 参与者 -->
    <template v-if="editor.selectedParticipant !== null">
      <h3 class="inspector-title">
        {{ t.editor.seq.participantTitle.replace('{name}', editor.selectedParticipant.name) }}
      </h3>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.name }}</span>
        <input
          type="text"
          :value="editor.selectedParticipant.name"
          @change="
            editor.updateParticipant(editor.selectedParticipant!.id, { name: eventValue($event) })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.kind }}</span>
        <select
          :value="editor.selectedParticipant.kind"
          @change="
            editor.updateParticipant(editor.selectedParticipant!.id, {
              kind: participantKindOf($event),
            })
          "
        >
          <option
            v-for="option in participantKindOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.stereotype }}</span>
        <input
          type="text"
          :value="editor.selectedParticipant.stereotype ?? ''"
          placeholder="control / service"
          @change="
            editor.updateParticipant(editor.selectedParticipant!.id, {
              stereotype: eventValue($event),
            })
          "
        />
      </label>
      <div class="row-actions">
        <button type="button" @click="editor.addActivation(editor.selectedParticipant!.id)">
          {{ t.editor.seq.addActivation }}
        </button>
        <button type="button" class="danger" @click="editor.removeSelected()">
          {{ t.editor.seq.deleteParticipant }}
        </button>
      </div>
    </template>

    <!-- 消息 -->
    <template v-else-if="editor.selectedMessage !== null">
      <h3 class="inspector-title">
        {{
          t.editor.seq.messageTitle.replace(
            '{label}',
            editor.selectedMessage.label || t.editor.seq.noLabel,
          )
        }}
      </h3>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.text }}</span>
        <input
          type="text"
          :value="editor.selectedMessage.label"
          @change="editor.updateMessage(editor.selectedMessage!.id, { label: eventValue($event) })"
        />
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.kind }}</span>
        <select
          :value="editor.selectedMessage.kind"
          @change="
            editor.updateMessage(editor.selectedMessage!.id, {
              kind: messageKindOf($event),
            })
          "
        >
          <option v-for="option in messageKindOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.sourceParticipant }}</span>
        <select
          :value="editor.selectedMessage.sourceParticipantId"
          @change="
            editor.updateMessage(editor.selectedMessage!.id, {
              sourceParticipantId: eventValue($event),
            })
          "
        >
          <option v-for="option in participantOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.targetParticipant }}</span>
        <select
          :value="editor.selectedMessage.targetParticipantId"
          @change="
            editor.updateMessage(editor.selectedMessage!.id, {
              targetParticipantId: eventValue($event),
            })
          "
        >
          <option v-for="option in participantOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <div class="row-actions">
        <span class="order-label">{{
          t.editor.seq.orderLabel.replace('{order}', String(editor.selectedMessage.order))
        }}</span>
        <button type="button" @click="editor.moveMessage(editor.selectedMessage!.id, -1)">
          {{ t.editor.seq.moveUp }}
        </button>
        <button type="button" @click="editor.moveMessage(editor.selectedMessage!.id, 1)">
          {{ t.editor.seq.moveDown }}
        </button>
      </div>
      <button type="button" class="danger" @click="editor.removeSelected()">
        {{ t.editor.seq.deleteMessage }}
      </button>
    </template>

    <!-- 激活条 -->
    <template v-else-if="editor.selectedActivation !== null">
      <h3 class="inspector-title">{{ t.editor.seq.activationTitle }}</h3>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.participant }}</span>
        <select
          :value="editor.selectedActivation.participantId"
          @change="
            editor.updateActivation(editor.selectedActivation!.id, {
              participantId: eventValue($event),
            })
          "
        >
          <option v-for="option in participantOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.fromOrder }}</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedActivation.fromOrder"
          @change="
            editor.updateActivation(editor.selectedActivation!.id, {
              fromOrder: eventNumber($event),
            })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.toOrder }}</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedActivation.toOrder"
          @change="
            editor.updateActivation(editor.selectedActivation!.id, { toOrder: eventNumber($event) })
          "
        />
      </label>
      <button type="button" class="danger" @click="editor.removeSelected()">
        {{ t.editor.seq.deleteActivation }}
      </button>
    </template>

    <!-- 组合片段 -->
    <template v-else-if="editor.selectedFragment !== null">
      <h3 class="inspector-title">
        {{ t.editor.seq.fragmentTitle.replace('{type}', editor.selectedFragment.type) }}
      </h3>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.type }}</span>
        <select
          :value="editor.selectedFragment.type"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, {
              type: fragmentTypeOf($event),
            })
          "
        >
          <option v-for="option in fragmentTypeOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.condition }}</span>
        <input
          type="text"
          :value="editor.selectedFragment.condition"
          :placeholder="t.editor.seq.conditionPlaceholder"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, { condition: eventValue($event) })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.fromOrder }}</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedFragment.fromOrder"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, { fromOrder: eventNumber($event) })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">{{ t.editor.seq.toOrder }}</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedFragment.toOrder"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, { toOrder: eventNumber($event) })
          "
        />
      </label>
      <button type="button" class="danger" @click="editor.removeSelected()">
        {{ t.editor.seq.deleteFragment }}
      </button>
    </template>

    <p v-else class="empty-hint">{{ t.editor.seq.emptyHint }}</p>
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
  background: var(--ds-bg, #fff);
  border-left: 1px solid var(--ds-border, #e2e8f0);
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
.field-label {
  font-size: 12px;
  color: var(--ds-text-muted, #64748b);
}
.field input[type='text'],
.field input[type='number'],
.field select {
  padding: 6px 8px;
  border: 1px solid var(--ds-border, #cbd5e1);
  border-radius: 6px;
  font-size: 13px;
  background: var(--ds-bg, #fff);
  color: var(--ds-text, #1e293b);
}
.row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.row-actions button,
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
.order-label {
  font-size: 12px;
  color: var(--ds-text-muted, #64748b);
}
.empty-hint {
  font-size: 13px;
  color: var(--ds-text-muted, #94a3b8);
}
</style>
