/*
 * 看板娘什么时候说什么：
 * - 鼠标移到导航、搜索按钮、明暗切换、音乐播放器、回到顶部、阅读模式按钮上时说一句
 * - 复制文字时提醒注明出处（在输入框里复制不算）
 * - 离开这个标签页 10 秒以上再回来时说「欢迎回来」
 * - 页面在前台累计半小时提醒休息一下（换页面、刷新也接着算，关掉标签页重新算）
 * 台词都在 lines.ts。startTalking 返回一个函数，调用它移除这里加的所有监听和定时器。
 */
import { isNavGroup, type NavItem } from '../../types'
import * as lines from './lines'

export { lines }

/** 优先级：正在说的话优先级更高时，新的话不打断它 */
export const PRIORITY = { hover: 3, poke: 5, chat: 5, greet: 6, back: 6, copy: 7, rest: 8, bye: 9 }

export interface TalkOptions {
  say(text: string, priority: number, ms?: number): void
  isDark(): boolean
  nav: NavItem[]
  /** 站点的 base，例如 /ymy/ */
  base: string
}

const READ_KEY = 'blog-live2d-read'
const REST_MS = 30 * 60 * 1000
const CHECK_MS = 10 * 1000
const AWAY_MS = 10 * 1000
const HOVER_AGAIN_MS = 15 * 1000
const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

function readStored() {
  try {
    return Number(sessionStorage.getItem(READ_KEY)) || 0
  } catch {
    return 0
  }
}
function store(ms: number) {
  try {
    sessionStorage.setItem(READ_KEY, String(Math.round(ms)))
  } catch {
    /* 浏览器禁用了存储，就只在这个页面里算 */
  }
}

export function startTalking(options: TalkOptions): () => void {
  const { say, base } = options

  /** 链接地址 → 配置里的写法：/ymy/archives.html → /archives */
  function linkOf(a: HTMLAnchorElement) {
    const url = new URL(a.href, location.href)
    if (url.origin !== location.origin) return ''
    let path = decodeURI(url.pathname)
    if (base !== '/' && path.startsWith(base)) path = '/' + path.slice(base.length)
    return path.replace(/\.html$/, '').replace(/(.)\/$/, '$1')
  }

  function groupLine(text: string | null) {
    const group = options.nav.find((item) => isNavGroup(item) && item.text === text)
    const children = group && isNavGroup(group) ? group.children.map((c) => c.text) : []
    return lines.groupLine(text ?? '', children)
  }

  /** 鼠标移到哪些东西上时说什么，按顺序找第一个匹配的 */
  const rules: { selector: string; text(el: Element): string }[] = [
    { selector: '.blog-nav__brand', text: () => lines.HOVER.brand },
    { selector: '.blog-nav__link[data-group]', text: (el) => groupLine(el.getAttribute('data-group')) },
    {
      selector: 'a.blog-nav__link, a.blog-nav__sublink',
      text: (el) => lines.navLine(linkOf(el as HTMLAnchorElement), el.textContent?.trim() ?? '')
    },
    { selector: '.blog-nav__btn:not(.is-menu)', text: () => lines.HOVER.search },
    { selector: '.blog-theme-icon', text: () => (options.isDark() ? lines.HOVER.toLight : lines.HOVER.toDark) },
    {
      selector: '.blog-fx-music .aplayer-body',
      text: (el) => (el.closest('.blog-fx-music--playing') ? lines.HOVER.musicPlaying : lines.HOVER.music)
    },
    { selector: '.blog-rightside__btn.is-top.is-visible', text: () => lines.HOVER.toTop },
    { selector: '.blog-rightside__btn[aria-label="阅读模式"]', text: () => lines.HOVER.readMode }
  ]

  // 鼠标在同一个东西上来回移动时只说一次：换了别的东西，或者过了 15 秒，才会再说
  let lastHover: Element | null = null
  let lastHoverAt = 0
  function onMouseOver(e: MouseEvent) {
    const target = e.target
    if (!(target instanceof Element)) return
    for (const rule of rules) {
      const el = target.closest(rule.selector)
      if (!el) continue
      const now = Date.now()
      if (el === lastHover && now - lastHoverAt < HOVER_AGAIN_MS) return
      lastHover = el
      lastHoverAt = now
      say(rule.text(el), PRIORITY.hover, 4000)
      return
    }
  }

  function onCopy(e: ClipboardEvent) {
    const target = e.target
    if (target instanceof Element && target.closest(EDITABLE)) return
    say(lines.COPY, PRIORITY.copy, 6000)
  }

  let hiddenAt = 0
  function onVisibility() {
    if (document.hidden) {
      hiddenAt = Date.now()
      return
    }
    if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) say(lines.pick(lines.WELCOME_BACK), PRIORITY.back, 4500)
    hiddenAt = 0
  }

  // 每 10 秒记一次在前台的时间。电脑睡眠、标签页在后台时定时器会停或变慢，一次最多算 20 秒
  let lastCheck = performance.now()
  const timer = window.setInterval(() => {
    const now = performance.now()
    const step = Math.min(now - lastCheck, CHECK_MS * 2)
    lastCheck = now
    if (document.hidden) return
    const read = readStored() + step
    if (read >= REST_MS) {
      say(lines.REST, PRIORITY.rest, 9000)
      store(0)
    } else {
      store(read)
    }
  }, CHECK_MS)

  document.addEventListener('mouseover', onMouseOver, { passive: true })
  document.addEventListener('copy', onCopy)
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    window.clearInterval(timer)
    document.removeEventListener('mouseover', onMouseOver)
    document.removeEventListener('copy', onCopy)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
