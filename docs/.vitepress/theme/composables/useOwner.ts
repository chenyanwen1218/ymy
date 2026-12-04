/*
 * 博主模式：这个浏览器在写作台（/write）登录过、存着 GitHub 令牌时，即刻、相册、心愿清单这些页面上
 * 显示发布和编辑的按钮。改动和写作台发文章一样直接提交到仓库，网站一两分钟后自动更新。
 * 访客的浏览器里没有令牌，看不到这些按钮。
 *
 * 本地测试（只在 localhost）：地址后面加 ?owner=mock，改用写作台的本地模拟仓库，
 * 提交的文件存在浏览器 localStorage 的 blog-writer:mock-repo 里，不会碰真的仓库。
 * 这个标签页里之后打开的页面都保持这个模式，加 ?owner=off 退出。
 *
 * 用法（只能在组件的 setup 里调用）：
 *   const owner = useOwner()
 *   <button v-if="owner.isOwner.value">发一条</button>
 *   const result = await owner.commit({ message: '发布即刻', additions: [{ path, content }] })
 * 出错时抛 WriterError，message 可以直接给用户看（errorText(err) 也行）。
 *
 * 这个文件由协调者维护，各功能模块不要直接改；需要改的话在报告里提出来。
 */
import { computed, onMounted, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import type { ThemeConfig } from '../types'
import type { CommitResult, DeployState, FileAddition, WriterBackend, WriterTarget } from '../writer/types'
import { TOKEN_STORAGE_KEY } from '../writer/constants'

export type OwnerMode = 'github' | 'mock' | null

/** 本地测试模式记在 sessionStorage 里：只对这个标签页有效 */
const MOCK_FLAG = 'blog-owner:mock'

/** 页面挂载以后才知道；服务端渲染和刚加载时都是 null，也就是访客看到的样子 */
const mode = ref<OwnerMode>(null)

function isLocalHost() {
  return typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
}

function detect(): OwnerMode {
  try {
    if (isLocalHost()) {
      const q = new URLSearchParams(location.search).get('owner')
      if (q === 'mock') sessionStorage.setItem(MOCK_FLAG, '1')
      if (q === 'off') sessionStorage.removeItem(MOCK_FLAG)
      if (sessionStorage.getItem(MOCK_FLAG) === '1') return 'mock'
    }
    return localStorage.getItem(TOKEN_STORAGE_KEY) ? 'github' : null
  } catch {
    // 浏览器禁用了本地存储
    return null
  }
}

/** 同一个令牌（或模拟仓库）只建一次后端 */
let cached: { key: string; backend: Promise<WriterBackend> } | null = null

export function useOwner() {
  const { theme } = useData<ThemeConfig>()

  onMounted(() => {
    mode.value = detect()
  })

  /** 和写作台用同一个仓库、同一个分支（blog.config.ts 的 writer） */
  const target = computed<WriterTarget>(() => {
    const w = theme.value.writer
    const [owner = '', repo = ''] = (w?.repo ?? '').split('/')
    const branch = w?.branch || 'main'
    const siteUrl = (w?.siteUrl || theme.value.siteUrl || '').replace(/\/*$/, '/')
    return { owner, repo, branch, siteUrl, deploys: branch === 'main' }
  })

  /** 连 GitHub（或模拟仓库）的后端。第一次用时才下载这部分代码 */
  function backend(): Promise<WriterBackend> {
    const m = mode.value
    if (!m) return Promise.reject(new Error('还没有登录写作台'))
    const token = m === 'github' ? localStorage.getItem(TOKEN_STORAGE_KEY) ?? '' : ''
    const t = target.value
    const key = `${m}|${t.owner}/${t.repo}@${t.branch}|${token}`
    if (cached?.key !== key) {
      const made =
        m === 'mock'
          ? import('../writer/lib/mock').then(({ createMockBackend }) => createMockBackend(t))
          : import('../writer/lib/github').then(({ createGitHubBackend }) => createGitHubBackend(t, token))
      cached = { key, backend: made }
      // 建失败了下次重来
      made.catch(() => {
        if (cached?.key === key) cached = null
      })
    }
    return cached!.backend
  }

  /**
   * 一次提交多个文件，要么全成功要么全不生效。
   * 不传 expectedHeadOid 时用分支现在的位置：提交前分支被别处改过（比如另一台设备刚发布过）就失败，不会盖掉那边的修改。
   * 先读文件、改完再提交的（例如心愿清单），读之前先 headOid() 记下位置，提交时传进来。
   */
  async function commit(input: {
    message: string
    additions: FileAddition[]
    deletions?: string[]
    expectedHeadOid?: string
  }): Promise<CommitResult> {
    const b = await backend()
    return b.commit(input)
  }

  /** 读仓库里的一个文本文件（最新版本，不是网站构建时的版本）；不存在时返回 null */
  async function readFile(path: string): Promise<{ text: string; sha: string } | null> {
    return (await backend()).readFile(path)
  }

  /** 分支最新一次提交的 oid */
  async function headOid(): Promise<string> {
    return (await backend()).headOid()
  }

  /** 某次提交触发的网站部署进度（令牌没有 Actions 权限时是 unknown） */
  async function deployState(oid: string): Promise<DeployState> {
    return (await backend()).deployState(oid)
  }

  /** 去写作台登录的地址 */
  const loginUrl = withBase('/write')

  return {
    mode: computed(() => mode.value),
    isOwner: computed(() => mode.value !== null),
    target,
    backend,
    commit,
    readFile,
    headOid,
    deployState,
    loginUrl
  }
}
