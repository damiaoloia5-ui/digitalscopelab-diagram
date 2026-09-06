<script setup lang="ts">
/**
 * 时序图检查器（C3）：参与者/消息/激活条/组合片段 四类对象编辑。
 * 全部经 sequence 命令（可撤销）。
 */
import { computed } from 'vue'

import { useSequenceEditorStore } from '@/stores/sequence-editor'

const editor = useSequenceEditorStore()

const PARTICIPANT_KIND_OPTIONS = [
  { value: 'participant', label: '参与者（矩形）' },
  { value: 'actor', label: '角色（人形）' },
]
const MESSAGE_KIND_OPTIONS = [
  { value: 'message', label: '消息（实线）' },
  { value: 'return', label: '返回（虚线）' },
  { value: 'self-message', label: '自消息' },
]
const FRAGMENT_TYPE_OPTIONS = [
  { value: 'alt', label: 'alt（互斥分支）' },
  { value: 'opt', label: 'opt（可选）' },
  { value: 'loop', label: 'loop（循环）' },
]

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
      <h3 class="inspector-title">参与者 · {{ editor.selectedParticipant.name }}</h3>
      <label class="field">
        <span class="field-label">名称</span>
        <input
          type="text"
          :value="editor.selectedParticipant.name"
          @change="
            editor.updateParticipant(editor.selectedParticipant!.id, { name: eventValue($event) })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">种类</span>
        <select
          :value="editor.selectedParticipant.kind"
          @change="
            editor.updateParticipant(editor.selectedParticipant!.id, {
              kind: participantKindOf($event),
            })
          "
        >
          <option
            v-for="option in PARTICIPANT_KIND_OPTIONS"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">构造型（可选）</span>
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
          添加激活条
        </button>
        <button type="button" class="danger" @click="editor.removeSelected()">删除参与者</button>
      </div>
    </template>

    <!-- 消息 -->
    <template v-else-if="editor.selectedMessage !== null">
      <h3 class="inspector-title">消息 · {{ editor.selectedMessage.label || '（无文本）' }}</h3>
      <label class="field">
        <span class="field-label">文本</span>
        <input
          type="text"
          :value="editor.selectedMessage.label"
          @change="editor.updateMessage(editor.selectedMessage!.id, { label: eventValue($event) })"
        />
      </label>
      <label class="field">
        <span class="field-label">种类</span>
        <select
          :value="editor.selectedMessage.kind"
          @change="
            editor.updateMessage(editor.selectedMessage!.id, {
              kind: messageKindOf($event),
            })
          "
        >
          <option v-for="option in MESSAGE_KIND_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">源参与者</span>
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
        <span class="field-label">目标参与者</span>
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
        <span class="order-label">序号 {{ editor.selectedMessage.order }}</span>
        <button type="button" @click="editor.moveMessage(editor.selectedMessage!.id, -1)">
          上移
        </button>
        <button type="button" @click="editor.moveMessage(editor.selectedMessage!.id, 1)">
          下移
        </button>
      </div>
      <button type="button" class="danger" @click="editor.removeSelected()">删除消息</button>
    </template>

    <!-- 激活条 -->
    <template v-else-if="editor.selectedActivation !== null">
      <h3 class="inspector-title">激活条</h3>
      <label class="field">
        <span class="field-label">参与者</span>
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
        <span class="field-label">起始序号</span>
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
        <span class="field-label">结束序号</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedActivation.toOrder"
          @change="
            editor.updateActivation(editor.selectedActivation!.id, { toOrder: eventNumber($event) })
          "
        />
      </label>
      <button type="button" class="danger" @click="editor.removeSelected()">删除激活条</button>
    </template>

    <!-- 组合片段 -->
    <template v-else-if="editor.selectedFragment !== null">
      <h3 class="inspector-title">组合片段 · {{ editor.selectedFragment.type }}</h3>
      <label class="field">
        <span class="field-label">类型</span>
        <select
          :value="editor.selectedFragment.type"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, {
              type: fragmentTypeOf($event),
            })
          "
        >
          <option v-for="option in FRAGMENT_TYPE_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">条件 / 标签</span>
        <input
          type="text"
          :value="editor.selectedFragment.condition"
          placeholder="如：密码错误 / 可选步骤 / 最多三次"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, { condition: eventValue($event) })
          "
        />
      </label>
      <label class="field">
        <span class="field-label">起始序号</span>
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
        <span class="field-label">结束序号</span>
        <input
          type="number"
          min="0"
          :value="editor.selectedFragment.toOrder"
          @change="
            editor.updateFragment(editor.selectedFragment!.id, { toOrder: eventNumber($event) })
          "
        />
      </label>
      <button type="button" class="danger" @click="editor.removeSelected()">删除片段</button>
    </template>

    <p v-else class="empty-hint">选中画布中的参与者 / 消息 / 激活条 / 片段查看属性</p>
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
