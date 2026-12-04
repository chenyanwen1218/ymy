/*
 * 界面测试用的假后端：实现 WriterBackend，不连 GitHub。
 * run.mjs 用 Chrome DevTools Protocol 的 Page.addScriptToEvaluateOnNewDocument 在页面脚本之前注入它；
 * 写作台只在 localhost、地址带 ?fake=1、并且有 window.__WRITER_FAKE_BACKEND__ 时才会用（见 WriterApp.vue 的 fakeBackend()）。
 *
 * 初始文章：window.__WRITER_FAKE_SEED__（[{ path, text }]，run.mjs 注入）。
 * 仓库内容存在 sessionStorage（刷新页面还在，换标签页就没了）。
 * 测试开关：localStorage 的 writer-fake-options（JSON），例如
 *   { "listError": true }  列表读取失败    { "empty": true }  仓库里没有文章
 *   { "deploys": true }    当成提交到 main，会查部署进度    { "deployFail": true }  部署失败
 *   { "branch": "writer-test" }  当成写作台配的是这个分支（不是 main 时是试用，不会更新网站）
 *   { "delay": 800 }       每个请求多等一会儿（看加载中的样子）
 * 控制台里可以用 window.__WRITER_FAKE_REPO__.simulateRemoteEdit(path, text) 模拟别处改了文章（测冲突）。
 */
;(() => {
  // 测试脚本在每个页面都会注入，空白页（about:blank）不能用 sessionStorage，跳过
  if (!/^https?:$/.test(location.protocol)) return
  const REPO_KEY = 'writer-fake-repo'
  /** 测试开关每次都重新读，测试中途改了马上生效（例如先让列表出错，点「重试」时变成没有文章） */
  const options = () => {
    try {
      return JSON.parse(localStorage.getItem('writer-fake-options') || '{}') || {}
    } catch {
      return {}
    }
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const wait = (times = 1) => {
    const d = options().delay
    return sleep((typeof d === 'number' ? d : 250) * times)
  }

  class WriterError extends Error {
    constructor(code, message) {
      super(message)
      this.name = 'WriterError'
      this.code = code
    }
  }

  function hash(text) {
    let a = 0x811c9dc5
    for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0
    return a.toString(16).padStart(8, '0') + text.length.toString(16).padStart(6, '0')
  }
  const newOid = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('')

  function load() {
    try {
      const s = JSON.parse(sessionStorage.getItem(REPO_KEY) || 'null')
      if (s && s.files) return s
    } catch {}
    const files = {}
    for (const f of window.__WRITER_FAKE_SEED__ || []) files[f.path] = { text: f.text, sha: hash(f.text) }
    return { files, head: newOid(), commits: [] }
  }
  function save(state) {
    sessionStorage.setItem(REPO_KEY, JSON.stringify(state))
  }
  let state = load()
  save(state)

  const blobToDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = () => reject(r.error)
      r.readAsDataURL(blob)
    })

  window.__WRITER_FAKE_REPO__ = {
    get state() {
      return state
    },
    simulateRemoteEdit(path, text) {
      state.files[path] = { text, sha: hash(text) }
      state.head = newOid()
      save(state)
    },
    reset() {
      sessionStorage.removeItem(REPO_KEY)
    }
  }

  window.__WRITER_FAKE_BACKEND__ = function createFakeBackend(appTarget) {
    const o = options()
    const target = o.branch
      ? { ...appTarget, branch: o.branch, deploys: o.branch === 'main' }
      : o.deploys
        ? { ...appTarget, branch: 'main', deploys: true }
        : appTarget
    const slugOf = (path) => path.replace(/^docs\/posts\//, '').replace(/\.md$/, '')

    return {
      mode: 'github',
      target,
      async verify() {
        await wait()
        return { login: 'sakura-writer', name: '小樱', avatarUrl: '' }
      },
      async listPosts() {
        await wait(2)
        const o = options()
        // listError: true 是网络不通；'unauthorized' 是令牌过期
        if (o.listError === 'unauthorized') throw new WriterError('unauthorized', '令牌无效或已经过期。请重新登录。')
        if (o.listError) throw new WriterError('network', '连不上 GitHub，请检查网络后再试。')
        if (o.empty) return []
        return Object.entries(state.files)
          .filter(([path, f]) => path.startsWith('docs/posts/') && path.endsWith('.md') && typeof f.text === 'string')
          .map(([path, f]) => ({ path, slug: slugOf(path), sha: f.sha, text: f.text }))
      },
      async readFile(path) {
        await sleep(120)
        const f = state.files[path]
        return f && typeof f.text === 'string' ? { text: f.text, sha: f.sha } : null
      },
      async commit(input) {
        await wait(2)
        if (input.expectedHeadOid && input.expectedHeadOid !== state.head) {
          throw new WriterError('conflict', '仓库在你读取之后被别处更新过，这次没有提交。请刷新后再试。')
        }
        for (const path of input.deletions || []) {
          if (!state.files[path]) throw new WriterError('not_found', `要删除的文件 ${path} 不存在`)
          delete state.files[path]
        }
        for (const a of input.additions) {
          if (typeof a.content === 'string') state.files[a.path] = { text: a.content, sha: hash(a.content) }
          else state.files[a.path] = { dataUrl: await blobToDataUrl(a.content), sha: newOid() }
        }
        const oid = newOid()
        state.head = oid
        state.commits.push({
          oid,
          time: Date.now(),
          message: input.message,
          additions: input.additions.map((a) => a.path),
          deletions: input.deletions || []
        })
        save(state)
        return { oid, url: `https://github.com/${target.owner}/${target.repo}/commit/${oid}` }
      },
      async headOid() {
        return state.head
      },
      async deployState(oid) {
        if (!target.deploys) return 'none'
        const c = state.commits.find((x) => x.oid === oid)
        if (!c) return 'unknown'
        const elapsed = Date.now() - c.time
        if (elapsed < 4000) return 'pending'
        if (elapsed < 9000) return 'running'
        return options().deployFail ? 'failure' : 'success'
      },
      rawUrl(repoPath) {
        const f = state.files[repoPath]
        if (f && f.dataUrl) return f.dataUrl
        if (repoPath.startsWith('docs/public/')) return '/' + repoPath.slice('docs/public/'.length)
        if (repoPath.startsWith('docs/')) return '/' + repoPath.slice('docs/'.length)
        return ''
      }
    }
  }
})()
