/**
 * 本地草稿保险箱（Phase E）：IndexedDB 封装（原生 API，无依赖）。
 * 每篇文章一条记录：content/title/cursor/updatedAt/seq；800ms 防抖写入由调用方控制，
 * 本模块只负责可靠落地与恢复检测。
 */

const DB_NAME = 'dsl-blog-authoring'
const STORE = 'drafts'
const DB_VERSION = 1

export interface LocalDraft {
  postId: string
  title: string
  content: string
  cursorOffset: number
  /** 本地更新时间（ms）；与服务器 updatedAt 比较 detects 未同步修改 */
  localUpdatedAt: number
  seq: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'postId' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'))
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = action(tx.objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 操作失败'))
    tx.oncomplete = () => db.close()
  })
}

export async function saveLocalDraft(
  draft: Omit<LocalDraft, 'localUpdatedAt' | 'seq'> & { seq?: number },
): Promise<LocalDraft> {
  const record: LocalDraft = {
    ...draft,
    localUpdatedAt: Date.now(),
    seq: draft.seq ?? 0,
  }
  await withStore('readwrite', (store) => store.put(record) as unknown as IDBRequest<IDBValidKey>)
  return record
}

export async function loadLocalDraft(postId: string): Promise<LocalDraft | null> {
  const result = await withStore(
    'readonly',
    (store) => store.get(postId) as IDBRequest<LocalDraft | undefined>,
  )
  return result ?? null
}

export async function deleteLocalDraft(postId: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(postId) as unknown as IDBRequest<undefined>)
}

/**
 * 恢复检测：本地存在记录且（a）无 seq 标记的服务器同步时间，或（b）本地更新晚于
 * 服务器版本 → 视为「未同步的本地修改」。
 */
export function isLocalNewer(local: LocalDraft | null, serverUpdatedAt: string | null): boolean {
  if (local === null) return false
  if (serverUpdatedAt === null) return true
  return local.localUpdatedAt > new Date(serverUpdatedAt).getTime() + 2000 // 2s 时钟容差
}

/** 离线编辑可用性探测（autosave 状态指示用） */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine !== true
}
