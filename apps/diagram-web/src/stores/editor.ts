import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import {
  erModelToDocument,
  parseSqlToErModel,
  type DiagramDocument,
  type DocumentViewport,
  type ErEntityNode,
  type ParseIssue,
} from '@digitalscopelab/diagram-core'

import { measureEntityNode } from '@/components/er/measure'

/**
 * 编辑器状态（P5：生成与浏览；P6 接入命令栈编辑与草稿）。
 *
 * viewport 是高频交互状态：只存于 store，序列化/保存时写回 document。
 */

export const useEditorStore = defineStore('editor', () => {
  const document = ref<DiagramDocument | null>(null)
  const parseIssues = ref<ParseIssue[]>([])
  const modelIssues = ref<string[]>([])
  const generating = ref(false)
  const selectedNodeId = ref<string | null>(null)
  const viewport = ref<DocumentViewport>({ x: 80, y: 60, zoom: 1 })
  /** 画布内容尺寸（ErCanvas 挂载时注册，供 fit 使用） */
  const canvasSize = ref({ width: 0, height: 0 })
  /** 请求画布在下一帧 fit（生成新文档后置位） */
  const fitRequested = ref(0)

  const selectedNode = computed(
    () =>
      (document.value?.nodes.find((node) => node.id === selectedNodeId.value) as
        ErEntityNode | undefined) ?? null,
  )

  const entityCount = computed(() => document.value?.nodes.length ?? 0)
  const relationCount = computed(() => document.value?.edges.length ?? 0)
  const hasResult = computed(() => document.value !== null && document.value.nodes.length > 0)

  function generateFromSql(sql: string): void {
    generating.value = true
    try {
      const result = parseSqlToErModel(sql)
      parseIssues.value = result.parseIssues
      modelIssues.value = result.issues

      if (result.model.entities.length > 0) {
        document.value = erModelToDocument(result.model, {
          name: guessDocumentName(sql),
        })
        selectedNodeId.value = null
        fitRequested.value += 1
      } else {
        document.value = null
      }
    } finally {
      generating.value = false
    }
  }

  function selectNode(nodeId: string | null): void {
    selectedNodeId.value = nodeId
  }

  function setViewport(next: DocumentViewport): void {
    viewport.value = next
  }

  function panBy(deltaX: number, deltaY: number): void {
    viewport.value = {
      ...viewport.value,
      x: viewport.value.x + deltaX,
      y: viewport.value.y + deltaY,
    }
  }

  function zoomAt(screenX: number, screenY: number, factor: number): void {
    const current = viewport.value
    const nextZoom = Math.min(2.5, Math.max(0.15, current.zoom * factor))
    if (nextZoom === current.zoom) return
    // 保持光标下的世界坐标不动：screen = pan + world * zoom
    const worldX = (screenX - current.x) / current.zoom
    const worldY = (screenY - current.y) / current.zoom
    viewport.value = {
      zoom: nextZoom,
      x: screenX - worldX * nextZoom,
      y: screenY - worldY * nextZoom,
    }
  }

  function fitView(): void {
    if (document.value === null || document.value.nodes.length === 0) return
    const { width, height } = canvasSize.value
    if (width <= 0 || height <= 0) return

    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const node of document.value.nodes) {
      const metrics = measureEntityNode(node)
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + metrics.width)
      maxY = Math.max(maxY, node.position.y + metrics.height)
    }

    const padding = 60
    const zoom = Math.min(
      1.2,
      Math.max(
        0.15,
        Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY)),
      ),
    )
    viewport.value = {
      zoom,
      x: width / 2 - ((minX + maxX) / 2) * zoom,
      y: height / 2 - ((minY + maxY) / 2) * zoom,
    }
  }

  function resetView(): void {
    viewport.value = { x: 80, y: 60, zoom: 1 }
  }

  function registerCanvasSize(width: number, height: number): void {
    canvasSize.value = { width, height }
  }

  function clear(): void {
    document.value = null
    parseIssues.value = []
    modelIssues.value = []
    selectedNodeId.value = null
  }

  return {
    document,
    parseIssues,
    modelIssues,
    generating,
    selectedNodeId,
    selectedNode,
    viewport,
    canvasSize,
    fitRequested,
    entityCount,
    relationCount,
    hasResult,
    generateFromSql,
    selectNode,
    setViewport,
    panBy,
    zoomAt,
    fitView,
    resetView,
    registerCanvasSize,
    clear,
  }
})

function guessDocumentName(sql: string): string {
  const match = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([\w$]+)/i.exec(sql)
  if (match?.[1] !== undefined) return `ER 图 · ${match[1]} 等`
  return '未命名 ER 图'
}
