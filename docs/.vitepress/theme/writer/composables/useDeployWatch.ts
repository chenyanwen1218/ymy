/* 发布后看网站有没有更新好：提交到 main 时每 5 秒问一次 backend.deployState，结果显示在顶部的提示条里 */
import type { DeployState, WriterBackend } from '../types'
import { postUrl } from '../lib/paths'
import { showToast } from './useToast'

const POLL_MS = 5000
/** 最多等多久（GitHub Actions 排队久的时候也够了） */
const GIVE_UP_MS = 15 * 60_000

const running = new Set<() => void>()

/** 退出登录时停掉所有还在查的 */
export function stopDeployWatches() {
  for (const stop of [...running]) stop()
}

/** 发布成功后调用：显示「已发布」，提交到 main 时接着查网站的更新进度 */
export function announcePublished(backend: WriterBackend, oid: string, slug: string, verb: '已发布' | '已更新') {
  const { target } = backend
  if (backend.mode === 'mock') {
    showToast(`${verb}到本地测试仓库（只在这个浏览器里，不会提交到 GitHub）`, { kind: 'success', duration: 6000 })
    return
  }
  if (!target.deploys) {
    showToast(`${verb}。已提交到 ${target.branch} 分支（试用中，网站不会更新）`, { kind: 'success', duration: 8000 })
    return
  }

  const articleUrl = postUrl(target.siteUrl, slug)
  const actionsUrl = `https://github.com/${target.owner}/${target.repo}/actions`
  const toast = showToast(`${verb}，网站更新中…`, { kind: 'success', loading: true, duration: 0 })
  const started = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const stop = () => {
    stopped = true
    clearTimeout(timer)
    running.delete(stop)
  }
  running.add(stop)

  async function poll() {
    if (stopped) return
    let state: DeployState
    try {
      state = await backend.deployState(oid)
    } catch {
      state = 'unknown'
    }
    if (stopped) return

    if (state === 'success') {
      toast.update({ text: '网站已更新', kind: 'success', loading: false, action: { label: '查看文章', href: articleUrl }, duration: 15000 })
      return stop()
    }
    if (state === 'failure') {
      toast.update({ text: '网站更新失败', kind: 'error', loading: false, action: { label: '查看原因', href: actionsUrl }, duration: 0 })
      return stop()
    }
    if (state === 'none') {
      toast.update({ text: `已提交到 ${target.branch} 分支（试用中，网站不会更新）`, loading: false, duration: 8000 })
      return stop()
    }
    if (state === 'unknown') {
      // 查不到部署进度（例如令牌没有读 Actions 的权限）：不再查了
      toast.update({ text: `${verb}。已提交，一两分钟后网站会更新`, loading: false, duration: 10000 })
      return stop()
    }
    // pending、running
    toast.update({ text: `${verb}，网站更新中…`, loading: true, duration: 0 })
    if (Date.now() - started > GIVE_UP_MS) {
      toast.update({ text: '已提交，网站还在更新，稍后再看看', loading: false, action: { label: '查看进度', href: actionsUrl }, duration: 0 })
      return stop()
    }
    timer = setTimeout(poll, POLL_MS)
  }

  timer = setTimeout(poll, POLL_MS)
}
