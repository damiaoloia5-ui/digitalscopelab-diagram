/**
 * 本地草稿服务（IndexedDB 原生封装，无第三方依赖）。
 *
 * 目标：刷新/崩溃/断网不丢图。工作台使用固定槽位；保存节流由调用方控制。
 */

const DB_NAME = 'dsl-diagram'
const DB_VERSION = 1
const STORE_NAME = 'drafts'
export const WORKBENCH_DRAFT_KEY = 'workbench-sql-to-er'

export interface WorkbenchDraft {
  /** DiagramDocument JSON 文本（草稿阶段不做 schema 校验，恢复时校验） */
  documentJson: string | null
  sql: string
  savedAt: string
  revision: number
}

/** 图形图种（类图/时序图/流程图）工作台草稿：source 为 Java/DSL 源文本，键按图种隔离 */
export interface GraphWorkbenchDraft {
  documentJson: string | null
  source: string
  savedAt: string
  revision: number
}

export type GraphDraftType =
  | 'UML_CLASS'
  | 'UML_SEQUENCE'
  | 'UML_USE_CASE'
  | 'UML_ACTIVITY'
  | 'FLOWCHART'
  | 'DFD'
  | 'ARCHITECTURE'
  | 'FUNCTIONAL_MODULE'

export function graphDraftKey(type: GraphDraftType): string {
  return `workbench-graph-${type}`
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'))
  })
}

function wrapRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'))
  })
}

export async function saveDraft(
  key: string,
  draft: WorkbenchDraft | GraphWorkbenchDraft,
): Promise<void> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    await wrapRequest(tx.objectStore(STORE_NAME).put(draft, key))
  } finally {
    db.close()
  }
}

export async function loadDraft(key: string): Promise<WorkbenchDraft | GraphWorkbenchDraft | null> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const result = await wrapRequest<WorkbenchDraft | undefined>(
      tx.objectStore(STORE_NAME).get(key),
    )
    return result ?? null
  } finally {
    db.close()
  }
}

export async function clearDraft(key: string): Promise<void> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    await wrapRequest(tx.objectStore(STORE_NAME).delete(key))
  } finally {
    db.close()
  }
}
