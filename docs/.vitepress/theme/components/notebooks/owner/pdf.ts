/*
 * 笔记本里的「导入 PDF」「导出 PDF」用到的几件事：
 * - 按需下载导入、导出的代码（点按钮时才下载）；
 * - 读出每一页现在的样子（有草稿用草稿，没有用网站上发布的）；
 * - 删页、删笔记本以后，删掉再也没有页用到的背景图。
 * 本地测试（?owner=mock）时可以在页面上放 window.__nbPdfTest = { importPdf, exportPdf } 换成测试用的实现。
 */
import { withBase } from 'vitepress'
import type { InkDoc } from '../../../ink/types'
import { inkRepoPath, isLocalBackground } from '../../../ink/types'
import { normalizeDoc } from '../../../ink/core/doc'
import type { importPdf as ImportPdf } from '../../../ink/pdf/import'
import type { exportPdf as ExportPdf } from '../../../ink/pdf/export'
import { deleteBackgrounds, listBackgrounds } from '../../../ink/pdf/backgrounds'
import { data as notebookIndex } from '../notebooks.data'
import { notebookDataPath, versioned, type Notebook, type NotebookPage } from '../notebook'
import { parseNotebookYaml } from '../notebookYaml'
import { deletedNotebooks, sessionNotebooks, type PageView } from '../store'
import { getDraft, listDrafts } from './drafts'
import { backgroundHere, parseDraft, sessionDocs } from './state'
import type { Owner } from './actions'

interface TestHook {
  importPdf?: typeof ImportPdf
  exportPdf?: typeof ExportPdf
}

function testHook(owner: Owner): TestHook | null {
  if (owner.mode.value !== 'mock' || typeof window === 'undefined') return null
  return ((window as unknown as { __nbPdfTest?: TestHook }).__nbPdfTest as TestHook | undefined) ?? null
}

export async function loadImportPdf(owner: Owner): Promise<typeof ImportPdf> {
  return testHook(owner)?.importPdf ?? (await import('../../../ink/pdf/import')).importPdf
}

export async function loadExportPdf(owner: Owner): Promise<typeof ExportPdf> {
  return testHook(owner)?.exportPdf ?? (await import('../../../ink/pdf/export')).exportPdf
}

/* ---------- 一页现在的样子 ---------- */

/**
 * 网站上这一页的 JSON：这个标签页里刚发布的 → preferSite 时先网站后仓库，否则先仓库后网站
 * （编辑器要最新的，先读仓库；导出 PDF 页多，先读网站，网站还没有的再去仓库）
 */
export async function loadPublishedJson(owner: Owner, p: NotebookPage, preferSite = false): Promise<string> {
  const mine = sessionDocs.get(p.json)
  if (mine) return mine
  const fromRepo = async () => {
    try {
      return (await owner.readFile(inkRepoPath(p.json)))?.text ?? null
    } catch {
      return null
    }
  }
  const fromSite = async () => {
    try {
      const res = await fetch(withBase(versioned(p.json, p.updated)))
      if (!res.ok) return null
      const text = await res.text()
      // 本地预览服务器找不到文件时可能返回网页
      JSON.parse(text)
      return text
    } catch {
      return null
    }
  }
  const text = preferSite ? ((await fromSite()) ?? (await fromRepo())) : ((await fromRepo()) ?? (await fromSite()))
  if (text === null) throw new Error('这一页的文件没找到，刷新页面再试试。')
  return text
}

/** 一页现在的样子：有草稿用草稿，没有用网站上的 */
export async function loadPageDoc(owner: Owner, slug: string, view: PageView): Promise<InkDoc> {
  if (view.draft) {
    const d = await getDraft(`${slug}/${view.id}`)
    if (d) return parseDraft(d)
  }
  if (!view.page) throw new Error(`第 ${view.n} 页不见了（可能刚删掉）。`)
  return normalizeDoc(JSON.parse(await loadPublishedJson(owner, view.page, true)))
}

/* ---------- 删掉没人用的背景图 ---------- */

/**
 * 这台设备上的草稿、所有笔记本（仓库里最新的数据文件）里用到的背景图。
 * 有一本读不到（网络断了）时返回 null：不确定，就什么都不删
 */
async function backgroundsInUse(owner: Owner): Promise<Set<string> | null> {
  const used = new Set<string>()
  for (const d of await listDrafts()) {
    try {
      const img = parseDraft(d).paper.image
      if (img) used.add(img)
    } catch {
      // 读不出来的草稿：不知道它用了什么，什么都不删
      return null
    }
  }
  const slugs = new Set([...notebookIndex.notebooks.map((n) => n.slug), ...sessionNotebooks.keys()])
  for (const slug of slugs) {
    if (deletedNotebooks.has(slug)) continue
    let nb: Notebook | null = null
    try {
      const file = await owner.readFile(notebookDataPath(slug))
      nb = file ? parseNotebookYaml(file.text, slug) : (sessionNotebooks.get(slug) ?? null)
    } catch {
      return null
    }
    for (const p of nb?.pages ?? []) if (p.background) used.add(p.background)
  }
  return used
}

/**
 * 删页、删笔记本、放弃草稿以后调：candidates 里再也没有页用到的背景图，从这台设备上删掉。
 * 拿不准的时候（读不到某本笔记本）不删，背景图占的地方不大，留着也没关系。返回删掉了几张
 */
export async function cleanupBackgrounds(owner: Owner, candidates: string[]): Promise<number> {
  const list = [...new Set(candidates.filter(isLocalBackground))]
  if (!list.length) return 0
  try {
    const used = await backgroundsInUse(owner)
    if (!used) return 0
    const here = new Set((await listBackgrounds()).map((b) => b.src))
    const drop = list.filter((src) => !used.has(src) && here.has(src))
    if (drop.length) await deleteBackgrounds(drop)
    for (const src of drop) backgroundHere.set(src, false)
    return drop.length
  } catch {
    return 0
  }
}
