/*
 * 编辑页的自动保存：标题、属性、正文有改动后 800ms 把稿子存到本机（IndexedDB）。
 * 改回和网站上一模一样时，删掉本地稿子（列表里就不会再显示「未发布的修改」）。
 */
import { computed, ref, watch, type Ref } from 'vue'
import type { LocalDraft } from '../types'
import { deleteDraft, saveDraft } from '../lib/drafts'
import { draftSnapshot, errorText, plainCopy } from './utils'

/** idle：没有要保存的；pending：等着保存；saving：正在写；saved：刚存好；error：保存失败 */
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

let lastWrite: Promise<unknown> = Promise.resolve()

/** 等正在进行的保存写完（列表页读本地稿子之前用） */
export function waitForSaves(): Promise<void> {
  return lastWrite.then(
    () => undefined,
    () => undefined
  )
}

/**
 * draft：正在编辑的稿子；base：网站上的版本（或者新文章刚建好时）的内容快照。
 * 换了一份稿子时调用 reset(本机存着的内容快照)。
 */
export function useAutosave(draft: Ref<LocalDraft | null>, base: Ref<string>, delay = 800) {
  const state = ref<SaveState>('idle')
  const error = ref('')
  const snapshot = computed(() => (draft.value ? draftSnapshot(draft.value) : ''))
  /** 本机存着的稿子的内容；没有本地稿子时等于 base */
  const stored = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let chain: Promise<void> = Promise.resolve()

  /** 有没有没发布的修改：现在的内容和网站上的版本不一样 */
  const hasChanges = computed(() => !!draft.value && snapshot.value !== base.value)
  /** 有没有还没存到本机的改动 */
  const unsaved = computed(() => !!draft.value && snapshot.value !== stored.value)

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), delay)
  }

  watch(snapshot, () => {
    if (!draft.value || state.value === 'saving') return
    if (unsaved.value) {
      state.value = 'pending'
      schedule()
    } else if (state.value === 'pending') {
      // 改了又改回去了
      clearTimeout(timer)
      state.value = stored.value === base.value ? 'idle' : 'saved'
    }
  })

  // 离开编辑页时也会调用（组件卸载后 computed 已经停了），所以这里直接算快照
  async function write() {
    const d = draft.value
    if (!d) return
    const snap = draftSnapshot(d)
    if (snap === stored.value) return
    state.value = 'saving'
    try {
      if (snap === base.value) {
        await deleteDraft(d.key)
      } else {
        d.updatedAt = Date.now()
        await saveDraft(plainCopy(d))
      }
      stored.value = snap
      error.value = ''
      if (draftSnapshot(d) !== snap) {
        // 保存的时候又有新的改动
        state.value = 'pending'
        schedule()
      } else {
        state.value = snap === base.value ? 'idle' : 'saved'
      }
    } catch (err) {
      state.value = 'error'
      error.value = errorText(err)
    }
  }

  /** 马上保存（不等 800ms）。返回保存完成的 Promise */
  function flush(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    chain = chain.then(write)
    lastWrite = chain
    return chain
  }

  /** 取消还没开始的保存，等正在写的写完（发布成功后清理稿子之前用，免得清掉之后又被写回去） */
  async function settle() {
    clearTimeout(timer)
    timer = undefined
    await chain
  }

  function reset(storedSnapshot: string) {
    clearTimeout(timer)
    timer = undefined
    stored.value = storedSnapshot
    state.value = 'idle'
    error.value = ''
  }

  function dispose() {
    clearTimeout(timer)
    timer = undefined
  }

  return { state, error, hasChanges, unsaved, flush, settle, reset, dispose }
}
