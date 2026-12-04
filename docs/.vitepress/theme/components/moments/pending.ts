/*
 * 刚发布、刚删除、网站还没更新的即刻（只在博主的浏览器里用）。
 * 提交以后网站要等大约 1 分钟才更新，这段时间里即刻页先按这里记的显示：
 * 换页、刷新以后也还在（记在 localStorage 里），网站更新好了就自动去掉，最多记 30 分钟。
 */
import { ref } from 'vue'
import type { LocalMoment, MomentData } from './types'

const KEY = 'blog-moments:pending'
const KEEP = 30 * 60_000

type Mode = 'github' | 'mock'

interface Saved {
  added: { moment: MomentData & { body: string }; mode: Mode; at: number }[]
  removed: { id: string; mode: Mode; at: number }[]
}

/** 这个标签页里刚发布的（换页时不清空，照片用的 blob: 地址一直有效） */
export const added = ref<LocalMoment[]>([])
/** 刚删掉的 */
export const removed = ref<string[]>([])

function read(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    if (s && Array.isArray(s.added) && Array.isArray(s.removed)) return s
  } catch {}
  return { added: [], removed: [] }
}

function write(s: Saved) {
  try {
    if (s.added.length || s.removed.length) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {}
}

function revoke(m: LocalMoment) {
  for (const url of new Set([...m.local.full, ...m.local.thumb])) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

/** 记下刚发布的一条 */
export function rememberAdded(m: LocalMoment, mode: Mode) {
  added.value = [m, ...added.value.filter((x) => x.id !== m.id)]
  const { local: _local, ...moment } = m
  const s = read()
  s.added = [{ moment, mode, at: Date.now() }, ...s.added.filter((x) => x.moment.id !== m.id)]
  write(s)
}

/** 记下刚删掉的一条 */
export function rememberRemoved(id: string, mode: Mode) {
  const mine = added.value.find((x) => x.id === id)
  if (mine) {
    added.value = added.value.filter((x) => x !== mine)
    revoke(mine)
  }
  removed.value = [...new Set([...removed.value, id])]
  const s = read()
  s.added = s.added.filter((x) => x.moment.id !== id)
  s.removed = [...s.removed.filter((x) => x.id !== id), { id, mode, at: Date.now() }]
  write(s)
}

/**
 * 页面打开时调用：去掉网站已经更新好的和太久以前的，其余的接着显示。
 * built：网站上现有的即刻 id；photoUrl：刷新以后照片从哪里看（网站还没有这些照片，从仓库里直接读）
 */
export async function restorePending(built: Set<string>, mode: Mode, photoUrl: () => Promise<(src: string) => string>) {
  const s = read()
  const now = Date.now()
  s.added = s.added.filter((x) => now - x.at < KEEP && !built.has(x.moment.id))
  s.removed = s.removed.filter((x) => now - x.at < KEEP && built.has(x.id))
  write(s)

  removed.value = [...new Set([...removed.value, ...s.removed.filter((x) => x.mode === mode).map((x) => x.id)])]
  const have = new Set(added.value.map((x) => x.id))
  const missing = s.added.filter((x) => x.mode === mode && !have.has(x.moment.id))
  if (!missing.length) return
  let url: (src: string) => string
  try {
    url = await photoUrl()
  } catch {
    return
  }
  const restored: LocalMoment[] = missing.map(({ moment }) => {
    const full = moment.images.map((img) => url(img.src))
    const thumb = moment.images.map((img, i) => (img.thumb ? url(img.thumb) : full[i]))
    return { ...moment, local: { full, thumb } }
  })
  const ids = new Set(added.value.map((x) => x.id))
  added.value = [...added.value, ...restored.filter((x) => !ids.has(x.id))].sort((a, b) => b.timestamp - a.timestamp)
}
