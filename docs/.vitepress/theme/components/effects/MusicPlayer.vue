<script setup lang="ts">
/*
 * 左下角的音乐播放器（APlayer 吸底模式）：收起时是贴在左下角的小方块，展开后能看歌单、调进度。
 * 歌曲来源：theme.music.songs 不为空时直接用；否则用 Meting 接口读取 theme.music.meting 指定的歌单。
 * 歌单读取失败或超时（10 秒）就不显示播放器，只在控制台提示一次。
 */
import 'aplayer/dist/APlayer.min.css'
import APlayer from 'aplayer'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { useBlogConfig } from '../../composables/useBlog'
import type { MusicConfig, Song } from '../../types'

/** APlayer 的歌曲格式 */
interface Audio {
  name: string
  artist: string
  url: string
  cover?: string
  lrc?: string
}

/** 用到的 APlayer 实例成员（它没有类型声明） */
interface Player {
  paused: boolean
  audio: HTMLAudioElement
  options: { order: string; loop: string }
  list: { index: number }
  events: { events: Record<string, unknown>; trigger(name: string, data?: unknown): void }
  template: Record<'notice' | 'lrc' | 'listOl' | 'button', HTMLElement>
  on(name: string, callback: (data?: { text?: string }) => void): void
  destroy(): void
}

type Meting = NonNullable<MusicConfig['meting']>

const DEFAULT_API = 'https://api.i-meto.com/meting/api?server=:server&type=:type&id=:id&r=:r'
const TIMEOUT = 10000
/** 有的歌有歌词、有的没有时，没有的给一份空歌词（APlayer 只能整体选一种歌词方式） */
const EMPTY_LRC = 'data:text/plain;charset=utf-8,'

/** APlayer 的英文提示换成中文 */
const NOTICES: [RegExp, string][] = [
  [/skip forward/i, '这首歌暂时放不了，2 秒后切到下一首'],
  [/audio error/i, '这首歌暂时放不了'],
  [/LRC file/i, '歌词加载失败'],
  [/HLS/i, '不支持这种音频格式']
]

const theme = useBlogConfig()
const el = ref<HTMLElement | null>(null)

let player: Player | null = null
let controller: AbortController | null = null
let disposed = false
const cleanups: (() => void)[] = []

/** 歌名、歌手会被 APlayer 用 innerHTML 写进页面，去掉尖括号，免得接口返回的内容被当成网页代码 */
function safeText(value: unknown, fallback: string) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text.replace(/</g, '‹').replace(/>/g, '›') : fallback
}

/** 以 / 开头的本站地址加上 base；封面会放进 CSS 的 url('…')，引号、括号、空白要转义 */
function resolveUrl(value: unknown, forCss = false) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const url = withBase(value.trim())
  return forCss ? url.replace(/['"()\\\s]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')) : url
}

/** 歌词：网址原样用；直接写的歌词文本转成 data: 网址 */
function resolveLrc(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const text = value.trim()
  if (/\[\d{1,2}:\d{2}/.test(text) || text.includes('\n')) return EMPTY_LRC + encodeURIComponent(text)
  return resolveUrl(text)
}

function fromConfig(songs: Song[]): Audio[] {
  return songs
    .filter((s) => s && typeof s.url === 'string' && s.url.trim())
    .map((s) => ({
      name: safeText(s.name, '未知歌曲'),
      artist: safeText(s.artist, '未知歌手'),
      url: resolveUrl(s.url)!,
      cover: resolveUrl(s.cover, true),
      lrc: resolveLrc(s.lrc)
    }))
}

function metingUrl(meting: Meting) {
  const values: Record<string, string> = {
    server: meting.server,
    type: meting.type,
    id: String(meting.id),
    auth: '',
    r: String(Math.random())
  }
  return (meting.api || DEFAULT_API).replace(/:(server|type|id|auth|r)\b/g, (_, key: string) =>
    encodeURIComponent(values[key] ?? '')
  )
}

async function fromMeting(meting: Meting, signal: AbortSignal): Promise<Audio[]> {
  // 不带来源网址，接口不需要
  const res = await fetch(metingUrl(meting), { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!res.ok) throw new Error(`接口返回 ${res.status}`)
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error('接口返回的不是歌曲列表')
  return data
    .filter((item) => item && typeof item.url === 'string' && item.url)
    .map((item) => ({
      name: safeText(item.title ?? item.name, '未知歌曲'),
      artist: safeText(item.author ?? item.artist, '未知歌手'),
      url: item.url,
      cover: resolveUrl(item.pic ?? item.cover, true),
      lrc: resolveLrc(item.lrc)
    }))
}

async function loadSongs(music: MusicConfig): Promise<Audio[]> {
  if (music.songs?.length) return fromConfig(music.songs)
  if (!music.meting?.id) throw new Error('没有配置歌曲，也没有配置歌单')

  const ctrl = (controller = new AbortController())
  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, TIMEOUT)
  try {
    return await fromMeting(music.meting, ctrl.signal)
  } catch (err) {
    if (timedOut) throw new Error(`读取歌单超时（${TIMEOUT / 1000} 秒）`)
    throw err
  } finally {
    window.clearTimeout(timer)
  }
}

/** 控制台里的失败原因 */
function describe(err: unknown) {
  // fetch 连不上（断网、被拦截、跨域不允许）时是 TypeError，返回的不是 JSON 时是 SyntaxError
  if (err instanceof TypeError) return '连不上歌单接口'
  if (err instanceof SyntaxError) return '歌单接口返回的不是 JSON'
  return err instanceof Error ? err.message : String(err)
}

/** 给 APlayer 的按钮加上中文名称和键盘操作，提示和歌词占位换成中文 */
function enhance(p: Player, root: HTMLElement) {
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', '音乐播放器')

  const label = (selector: string, text: string) => {
    root.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      node.setAttribute('aria-label', text)
      node.title = text
      if (node.tagName !== 'BUTTON') {
        node.setAttribute('role', 'button')
        node.tabIndex = 0
      }
    })
  }
  /** APlayer 切换状态时只改 class，不一定发事件，所以直接看 class 的变化 */
  const watchClass = (node: Element | null, fn: () => void) => {
    if (!node) return
    fn()
    const mo = new MutationObserver(fn)
    mo.observe(node, { attributes: true, attributeFilter: ['class'] })
    cleanups.push(() => mo.disconnect())
  }

  label('.aplayer-icon-back', '上一首')
  label('.aplayer-icon-forward', '下一首')
  label('.aplayer-icon-menu', '歌单')
  label('.aplayer-icon-lrc', '歌词')

  // 播放、暂停：封面上按钮的 class 会在 aplayer-play 和 aplayer-pause 之间切换
  watchClass(p.template.button, () => {
    label('.aplayer-pic, .aplayer-icon-play', p.paused ? '播放' : '暂停')
    // 没在播放时不显示歌词条
    root.classList.toggle('blog-fx-music--playing', !p.paused)
  })

  // 展开、收起：外框上有没有 aplayer-narrow
  const switcher = root.querySelector('.aplayer-miniswitcher .aplayer-icon')
  watchClass(root, () => {
    const mini = root.classList.contains('aplayer-narrow')
    label('.aplayer-miniswitcher .aplayer-icon', mini ? '展开播放器' : '收起播放器')
    switcher?.setAttribute('aria-expanded', String(!mini))
  })

  const menu = root.querySelector('.aplayer-icon-menu')
  const listWrap = root.querySelector('.aplayer-list')
  watchClass(listWrap, () =>
    menu?.setAttribute('aria-expanded', String(!listWrap!.classList.contains('aplayer-list-hide')))
  )

  const lrcButton = root.querySelector('.aplayer-icon-lrc')
  watchClass(lrcButton, () =>
    lrcButton!.setAttribute('aria-pressed', String(!lrcButton!.classList.contains('aplayer-icon-lrc-inactivity')))
  )

  // 这几个按钮的状态存在 APlayer 的设置里；它自己的点击处理先注册，所以这里拿到的是新状态
  const ORDER: Record<string, string> = { list: '播放顺序：列表', random: '播放顺序：随机' }
  const LOOP: Record<string, string> = { all: '循环：全部', one: '循环：单曲', none: '循环：不循环' }
  const syncOrder = () => label('.aplayer-icon-order', ORDER[p.options.order] ?? '播放顺序')
  const syncLoop = () => label('.aplayer-icon-loop', LOOP[p.options.loop] ?? '循环方式')
  const syncVolume = () => label('.aplayer-icon-volume-down', p.audio.muted ? '取消静音' : '静音')
  syncOrder()
  syncLoop()
  syncVolume()
  root.querySelector('.aplayer-icon-order')?.addEventListener('click', syncOrder)
  root.querySelector('.aplayer-icon-loop')?.addEventListener('click', syncLoop)
  p.on('volumechange', syncVolume)

  // 歌单：每首歌是一个按钮，当前这首标成 aria-current；只有一首能用 Tab 选中，上下方向键在歌单里移动
  const ol = p.template.listOl
  ol.setAttribute('role', 'group')
  ol.setAttribute('aria-label', '歌单')
  const rows = () => Array.from(ol.children) as HTMLElement[]
  const syncRows = () =>
    !disposed &&
    rows().forEach((li, i) => {
      const current = i === p.list.index
      li.setAttribute('role', 'button')
      li.tabIndex = current ? 0 : -1
      if (current) li.setAttribute('aria-current', 'true')
      else li.removeAttribute('aria-current')
    })
  syncRows()
  // listswitch 在 APlayer 换歌之前触发，等它换完再更新
  p.on('listswitch', () => queueMicrotask(syncRows))
  const MOVE: Record<string, (i: number, n: number) => number> = {
    ArrowDown: (i, n) => Math.min(n - 1, i + 1),
    ArrowUp: (i) => Math.max(0, i - 1),
    Home: () => 0,
    End: (_, n) => n - 1
  }
  ol.addEventListener('keydown', (e) => {
    const list = rows()
    const from = list.indexOf(e.target as HTMLElement)
    const move = MOVE[e.key]
    if (from < 0 || !move) return
    e.preventDefault()
    const to = list[move(from, list.length)]
    list[from].tabIndex = -1
    to.tabIndex = 0
    to.focus()
  })

  // 用 span 做的按钮也能用回车、空格操作
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const target = e.target as HTMLElement
    if (target.tagName === 'BUTTON' || target.getAttribute('role') !== 'button') return
    e.preventDefault()
    target.click()
  }
  root.addEventListener('keydown', onKey)
  cleanups.push(() => root.removeEventListener('keydown', onKey))

  root.querySelector('.aplayer-notice')?.setAttribute('role', 'status')
  p.on('noticeshow', (data) => {
    const hit = NOTICES.find(([re]) => re.test(String(data?.text ?? '')))
    if (hit) p.template.notice.textContent = hit[1]
  })

  // 歌词条只是装饰，读屏软件不用念
  root.querySelector('.aplayer-lrc')?.setAttribute('aria-hidden', 'true')
  const lrcBox = p.template.lrc
  const fixLrc = () => {
    const line = lrcBox.children.length === 1 ? (lrcBox.firstElementChild as HTMLElement) : null
    if (line?.textContent === 'Loading') line.textContent = ''
    else if (line?.textContent === 'Not available') line.textContent = '暂无歌词'
  }
  fixLrc()
  const observer = new MutationObserver(fixLrc)
  observer.observe(lrcBox, { childList: true })
  cleanups.push(() => observer.disconnect())

  // 触屏上歌单每行加高到 44px，APlayer 按 33px 一行算的滚动位置要改一下
  const coarse = window.matchMedia('(pointer: coarse)')
  let scrollTimer = 0
  const scrollToCurrent = () => {
    if (disposed || !coarse.matches) return
    const ol = p.template.listOl
    const row = ol.children[p.list.index] as HTMLElement | undefined
    const first = ol.firstElementChild as HTMLElement | null
    if (!row || !first) return
    ol.scrollTop = row.offsetTop - first.offsetTop - (ol.clientHeight - row.offsetHeight) / 2
  }
  p.on('listshow', () => {
    if (!disposed) requestAnimationFrame(scrollToCurrent)
  })
  p.on('listswitch', () => {
    window.clearTimeout(scrollTimer)
    // APlayer 自己会用 0.5 秒平滑滚动，等它滚完再校正
    if (!disposed) scrollTimer = window.setTimeout(scrollToCurrent, 600)
  })
  cleanups.push(() => window.clearTimeout(scrollTimer))
}

onMounted(async () => {
  const music = theme.value.music
  let audios: Audio[]
  try {
    audios = await loadSongs(music)
    if (!audios.length) throw new Error('歌单里没有能播放的歌曲')
  } catch (err) {
    if (!disposed) console.warn(`[音乐播放器] ${describe(err)}，已隐藏播放器。`)
    return
  } finally {
    controller = null
  }
  const root = el.value
  if (disposed || !root) return

  const hasLrc = audios.some((a) => a.lrc)
  if (hasLrc) for (const a of audios) a.lrc ??= EMPTY_LRC
  root.classList.toggle('blog-fx-music--nolrc', !hasLrc)

  const accent = getComputedStyle(document.documentElement).getPropertyValue('--blog-accent').trim()
  const volume = Number(music.volume)

  // 创建时先关掉过渡动画，免得播放器一出现就从展开的样子滑到收起
  root.classList.add('blog-fx-music--still')
  const Ctor = APlayer as unknown as new (options: Record<string, unknown>) => Player
  try {
    player = new Ctor({
      container: root,
      fixed: true,
      mini: true,
      listFolded: true,
      listMaxHeight: '250px',
      autoplay: music.autoplay ?? false,
      ...(accent ? { theme: accent } : {}),
      loop: 'all',
      order: 'list',
      preload: 'none',
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.7,
      mutex: true,
      lrcType: hasLrc ? 3 : 0,
      audio: audios
    })
  } catch (err) {
    // 例如浏览器禁用了本地存储（APlayer 用它记住音量）
    player = null
    root.innerHTML = ''
    root.className = 'blog-fx-music'
    const reason = err instanceof Error ? err.message : String(err)
    console.warn(`[音乐播放器] 播放器创建失败（${reason}），已隐藏播放器。`)
    return
  }
  enhance(player, root)
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('blog-fx-music--still')))
})

onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  for (const fn of cleanups.splice(0)) fn()
  if (!player) return
  try {
    // 清掉 APlayer 里“出错后 2 秒切下一首”的定时器；destroy 清空音频地址会再触发一次 error，先把事件都摘掉
    player.events.trigger('listswitch')
    player.events.events = {}
    player.destroy()
  } catch {
    /* 已经销毁 */
  }
  player = null
})
</script>

<template>
  <div ref="el" class="blog-fx-music" />
</template>

<style>
/*
 * 覆盖 APlayer 自带的样式（全局样式，只作用于左下角这一个播放器）。
 * APlayer 默认是白底，这里全部换成博客的变量，变量自己会跟着明暗模式变。
 * 选择器都比 APlayer 自带的多一个 .blog-fx-music，保证能盖过去。
 */
.aplayer.blog-fx-music {
  /* 展开后的宽度：最多 400px，并给右下角的悬浮按钮留出位置 */
  --fx-music-w: min(400px, calc(100vw - 72px));
  font-family: var(--blog-font);
  color: var(--blog-text);
  background: transparent;
}
.aplayer.blog-fx-music.blog-fx-music--still,
.aplayer.blog-fx-music.blog-fx-music--still * {
  transition: none !important;
}
.aplayer.blog-fx-music.aplayer-fixed {
  z-index: var(--blog-z-float);
  max-width: var(--fx-music-w);
  /* 外框是透明的，不挡住下面的页面 */
  pointer-events: none;
}
.aplayer.blog-fx-music.aplayer-fixed .aplayer-body,
.aplayer.blog-fx-music.aplayer-fixed .aplayer-list {
  pointer-events: auto;
}

/* ---------- 主体 ---------- */
.aplayer.blog-fx-music.aplayer-fixed .aplayer-body {
  background: var(--blog-card);
  color: var(--blog-text);
  border-top-right-radius: var(--blog-radius-sm);
  box-shadow: var(--blog-shadow), 0 0 0 1px var(--blog-border);
  transition: transform 0.35s var(--blog-ease);
}
.aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-body {
  width: calc(var(--fx-music-w) - 18px) !important;
}
.aplayer.blog-fx-music .aplayer-pic {
  background-color: var(--blog-accent) !important;
  /* APlayer 自带的是 transition: all，收起展开时会让宽高跟着动 */
  transition: none;
}
.aplayer.blog-fx-music .aplayer-pic .aplayer-button {
  background: color-mix(in srgb, var(--blog-image-fallback) 55%, transparent);
  box-shadow: none;
  text-shadow: none;
}
.aplayer.blog-fx-music .aplayer-pic .aplayer-play,
.aplayer.blog-fx-music .aplayer-pic .aplayer-pause {
  border-color: var(--blog-on-image);
}
.aplayer.blog-fx-music .aplayer-pic .aplayer-button path {
  fill: var(--blog-on-image);
}
/* APlayer 给按钮写了 outline: none，键盘选中时要能看出来 */
.aplayer.blog-fx-music .aplayer-icon:focus-visible,
.aplayer.blog-fx-music .aplayer-pic:focus-visible,
.aplayer.blog-fx-music .aplayer-list ol li:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}
.aplayer.blog-fx-music .aplayer-pic:focus-visible,
.aplayer.blog-fx-music .aplayer-list ol li:focus-visible,
.aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon:focus-visible {
  outline-offset: -2px;
}

/* 展开时信息栏淡入；收起时直接隐藏（宽度不做动画，只改透明度） */
.aplayer.blog-fx-music.aplayer-fixed .aplayer-info {
  border-top: 0;
  transform: none;
  opacity: 1;
  transition: opacity 0.25s ease;
}
@starting-style {
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info {
    opacity: 0;
  }
}
.aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-info {
  display: none !important;
}
.aplayer.blog-fx-music .aplayer-info .aplayer-music .aplayer-title {
  color: var(--blog-text);
  font-weight: 600;
}
.aplayer.blog-fx-music .aplayer-info .aplayer-music .aplayer-author,
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time {
  color: var(--blog-text-3);
}
.aplayer.blog-fx-music .aplayer-icon {
  opacity: 1;
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time .aplayer-icon path {
  fill: var(--blog-text-2);
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time .aplayer-icon:hover path,
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time .aplayer-icon:focus-visible path {
  fill: var(--blog-accent);
}

/* 进度条、音量条 */
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-bar-wrap .aplayer-bar {
  background: var(--blog-border-strong);
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-bar-wrap .aplayer-bar .aplayer-loaded {
  background: color-mix(in srgb, var(--blog-text-3) 40%, transparent);
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-bar-wrap .aplayer-bar .aplayer-played,
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-bar-wrap .aplayer-bar .aplayer-played .aplayer-thumb,
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-volume-wrap .aplayer-volume-bar-wrap .aplayer-volume-bar .aplayer-volume {
  background: var(--blog-accent) !important;
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-volume-wrap .aplayer-volume-bar-wrap .aplayer-volume-bar {
  background: var(--blog-border-strong);
}
.aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-loading-icon svg path {
  fill: var(--blog-on-accent);
}

/* 右边展开 / 收起的小把手 */
.aplayer.blog-fx-music .aplayer-miniswitcher {
  background: var(--blog-card-alt);
  border-radius: 0 var(--blog-radius-sm) 0 0;
}
.aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon {
  position: relative;
}
.aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon path {
  fill: var(--blog-text-2);
}
.aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon:hover path,
.aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon:focus-visible path {
  fill: var(--blog-accent);
}

/* 提示（切歌失败等） */
.aplayer.blog-fx-music .aplayer-notice {
  background-color: var(--blog-card-alt);
  color: var(--blog-text-2);
  box-shadow: 0 0 0 1px var(--blog-border);
  font-family: var(--blog-font);
}

/* ---------- 歌单 ---------- */
.aplayer.blog-fx-music.aplayer-fixed .aplayer-list {
  background: var(--blog-card);
  border: 1px solid var(--blog-border);
  border-bottom: 0;
  border-top-right-radius: var(--blog-radius-sm);
  box-shadow: var(--blog-shadow);
  transition: opacity 0.2s ease, transform 0.35s var(--blog-ease), visibility 0s;
}
/* 收起歌单只改透明度和位移，不改高度 */
.aplayer.blog-fx-music.aplayer-fixed .aplayer-list.aplayer-list-hide {
  max-height: none !important;
  opacity: 0;
  transform: translateY(8px);
  visibility: hidden;
  transition: opacity 0.2s ease, transform 0.35s var(--blog-ease), visibility 0s 0.35s;
}
.aplayer.blog-fx-music .aplayer-list ol {
  scrollbar-width: thin;
  scrollbar-color: var(--blog-border-strong) transparent;
}
.aplayer.blog-fx-music .aplayer-list ol::-webkit-scrollbar-thumb {
  background-color: var(--blog-border-strong);
}
.aplayer.blog-fx-music .aplayer-list ol::-webkit-scrollbar-thumb:hover {
  background-color: var(--blog-text-3);
}
.aplayer.blog-fx-music .aplayer-list ol li {
  border-top-color: var(--blog-border);
  color: var(--blog-text);
}
.aplayer.blog-fx-music .aplayer-list ol li:hover {
  background: var(--blog-card-alt);
}
.aplayer.blog-fx-music .aplayer-list ol li.aplayer-list-light {
  background: var(--blog-accent-soft);
}
.aplayer.blog-fx-music .aplayer-list ol li .aplayer-list-cur {
  background-color: var(--blog-accent) !important;
}
.aplayer.blog-fx-music .aplayer-list ol li .aplayer-list-index,
.aplayer.blog-fx-music .aplayer-list ol li .aplayer-list-author {
  color: var(--blog-text-3);
}

/* ---------- 歌词：页面底部居中的一行，两边给播放器和悬浮按钮让位 ---------- */
.aplayer.blog-fx-music.aplayer-fixed .aplayer-lrc {
  left: 96px;
  right: 96px;
  bottom: 12px;
  text-shadow: none;
  /* 没在播放时不显示 */
  opacity: 0;
  transition: opacity 0.3s ease;
}
.aplayer.blog-fx-music.blog-fx-music--playing.aplayer-fixed .aplayer-lrc {
  opacity: 1;
}
/* 播放器展开时，歌词挪到它右边；屏幕太窄放不下就不显示 */
.aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-lrc {
  left: calc(var(--fx-music-w) + 16px);
}
@media (max-width: 720px) {
  .aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-lrc {
    visibility: hidden;
  }
}
.aplayer.blog-fx-music .aplayer-lrc p {
  color: var(--blog-text-2);
  font-size: 13px;
  /* 一圈页面底色的描边，压在正文、图片上都看得清 */
  text-shadow: 0 0 2px var(--blog-bg), 0 0 4px var(--blog-bg), 0 0 8px var(--blog-bg);
}
.aplayer.blog-fx-music .aplayer-lrc p.aplayer-lrc-current {
  /* 主题色往正文色靠一点：浅色模式更深、深色模式更亮，在页面底色上对比度够 */
  color: color-mix(in srgb, var(--blog-accent) 80%, var(--blog-text));
  font-weight: 600;
}
.aplayer.blog-fx-music.blog-fx-music--nolrc .aplayer-icon-lrc,
.aplayer.blog-fx-music.blog-fx-music--nolrc .aplayer-lrc {
  display: none !important;
}

/* ---------- 深色模式 ---------- */
.dark .aplayer.blog-fx-music.aplayer-fixed .aplayer-body {
  box-shadow: var(--blog-shadow), 0 0 0 1px var(--blog-border-strong);
}
.dark .aplayer.blog-fx-music.aplayer-fixed .aplayer-list {
  border-color: var(--blog-border-strong);
}
.dark .aplayer.blog-fx-music .aplayer-pic {
  filter: brightness(0.92);
}

/* ---------- 有鼠标的设备：收起时缩到屏幕左边，只露出把手，鼠标移上去或用 Tab 选中时滑出来 ---------- */
@media (hover: hover) and (pointer: fine) {
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-body {
    transform: translateX(-66px);
  }
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-body:hover {
    transform: none;
  }
  /* 只在用键盘选中时滑出；鼠标点完把手收起后，焦点还留在把手上，这时不应该一直露着。
     单独写一条：不认识 :has() 的浏览器只会丢掉这一条 */
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-body:has(:focus-visible) {
    transform: none;
  }
}

/* ---------- 触屏：收起时更小，能点的地方不小于 44px ---------- */
@media (hover: none), (pointer: coarse) {
  /* 收起：48px 的封面（点它播放、暂停）加一个窄把手 */
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-body,
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-pic {
    width: 48px !important;
    height: 48px;
  }
  /* 把手看起来只有 18px 宽，点击范围往右扩到 44px */
  .aplayer.blog-fx-music.aplayer-fixed.aplayer-narrow .aplayer-miniswitcher .aplayer-icon::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    right: -26px;
  }

  /* 展开：封面、歌名和进度条、“下一首”“歌单”两个 44px 的按钮、44px 宽的收起把手，排成一行 */
  .aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-body {
    width: calc(var(--fx-music-w) - 44px) !important;
    padding-right: 44px;
  }
  .aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-miniswitcher {
    width: 44px;
  }
  .aplayer.blog-fx-music.aplayer-fixed:not(.aplayer-narrow) .aplayer-miniswitcher .aplayer-icon {
    width: 18px;
    padding: 0 13px;
  }
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info {
    position: relative;
    padding: 10px 96px 0 12px;
  }
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-music {
    width: auto;
    margin: 0;
  }
  /* 按钮改成相对信息栏定位 */
  .aplayer.blog-fx-music .aplayer-info .aplayer-controller,
  .aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time {
    position: static;
  }
  .aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-time {
    width: 0;
    padding: 0;
  }
  /* 进度条的拖动范围加高到 32px */
  .aplayer.blog-fx-music .aplayer-info .aplayer-controller .aplayer-bar-wrap {
    margin: 0;
    padding: 15px 0;
  }
  /* 放不下的次要按钮不显示：播放用封面，换歌用歌单 */
  .aplayer.blog-fx-music .aplayer-info .aplayer-time-inner,
  .aplayer.blog-fx-music .aplayer-info .aplayer-volume-wrap,
  .aplayer.blog-fx-music .aplayer-info .aplayer-icon-order,
  .aplayer.blog-fx-music .aplayer-info .aplayer-icon-loop,
  .aplayer.blog-fx-music .aplayer-info .aplayer-icon-lrc,
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-back,
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-play {
    display: none !important;
  }
  /* 20px 的图标加 12px 内边距，点击范围 44px */
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-forward,
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-menu {
    top: 11px;
    bottom: auto;
    width: 20px;
    height: 20px;
    padding: 12px;
  }
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-forward {
    right: 44px;
  }
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-info .aplayer-icon-menu {
    right: 0;
  }
  .aplayer.blog-fx-music .aplayer-list ol li {
    height: 44px;
    line-height: 44px;
  }
  .aplayer.blog-fx-music .aplayer-list ol li .aplayer-list-cur {
    top: 11px;
  }
}
@media (max-width: 640px) {
  .aplayer.blog-fx-music.aplayer-fixed .aplayer-lrc {
    left: 72px;
    right: 68px;
    bottom: 8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .aplayer.blog-fx-music .aplayer-body,
  .aplayer.blog-fx-music .aplayer-info,
  .aplayer.blog-fx-music .aplayer-list,
  .aplayer.blog-fx-music .aplayer-lrc,
  .aplayer.blog-fx-music .aplayer-lrc .aplayer-lrc-contents,
  .aplayer.blog-fx-music .aplayer-lrc p,
  .aplayer.blog-fx-music .aplayer-miniswitcher .aplayer-icon {
    transition: none !important;
  }
}

@media print {
  .aplayer.blog-fx-music {
    display: none !important;
  }
}
</style>
