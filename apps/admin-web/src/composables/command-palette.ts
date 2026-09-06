import { inject, onBeforeUnmount, provide, ref, type InjectionKey, type Ref } from 'vue'

/**
 * Command Palette 注册表（Blog Authoring v1 Phase J）：
 * - 宿主（AdminLayout / 编辑器外壳）provideCommandPalette() 并渲染 <CommandPalette>；
 * - 页面/编辑器 useCommandPalette() 注册上下文命令（onScopeDispose 自动清理）；
 * - 全局 ⌘K/Ctrl+K 打开（编辑器内 Mod-K 已被链接动作消费时不抢键）。
 */

export interface PaletteCommand {
  id: string
  label: string
  /** 分组（导航 / 新建 / 编辑 / 文章 …） */
  group: string
  keywords?: string
  /** 展示用快捷键提示（如 ⌘S） */
  shortcut?: string
  run: () => void
}

export interface CommandPaletteState {
  commands: Ref<PaletteCommand[]>
  open: Ref<boolean>
  register: (owner: string, list: PaletteCommand[]) => void
  unregister: (owner: string) => void
  show: () => void
  hide: () => void
}

const KEY: InjectionKey<CommandPaletteState> = Symbol('dsl-command-palette')

export function provideCommandPalette(): CommandPaletteState {
  const commands = ref<PaletteCommand[]>([])
  const open = ref(false)
  const owners = new Map<string, PaletteCommand[]>()

  const recompute = (): void => {
    commands.value = [...owners.values()].flat()
  }

  const state: CommandPaletteState = {
    commands,
    open,
    register: (owner, list) => {
      owners.set(owner, list)
      recompute()
    },
    unregister: (owner) => {
      owners.delete(owner)
      recompute()
    },
    show: () => {
      open.value = true
    },
    hide: () => {
      open.value = false
    },
  }
  provide(KEY, state)
  return state
}

/** 页面/编辑器内注册上下文命令；组件卸载自动注销。无宿主时为 no-op。 */
export function useCommandPalette(): CommandPaletteState | null {
  const state = inject(KEY, null)
  if (state === null) return null
  return state
}

/** 注册一组命令并随当前组件生命周期自动清理 */
export function registerCommands(owner: string, list: PaletteCommand[]): void {
  const state = inject(KEY, null)
  if (state === null) return
  state.register(owner, list)
  onBeforeUnmount(() => state.unregister(owner))
}
