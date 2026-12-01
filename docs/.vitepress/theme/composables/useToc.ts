/* 文章目录：从正文里读出 h2 ~ h4，随滚动算出当前小节，点击时滚到对应标题并更新地址栏 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getScrollOffset, onContentUpdated } from 'vitepress'
import { prefersReducedMotion } from './useUi'
import { useScrollState } from './useScrollState'

export interface TocItem {
  id: string
  text: string
  /** 2 ~ 4，对应 h2 ~ h4 */
  level: number
}

/** 只读文章正文卡片里的标题（PostView 的 .blog-post-article），避开搜索弹窗等别处的 .vp-doc */
export const TOC_SELECTOR = ['h2', 'h3', 'h4'].map((h) => `.blog-post-article .vp-doc ${h}`).join(', ')

/** 标题里不算正文的部分：VitePress 加的 # 锚点、徽标 */
const IGNORE = '.header-anchor, .VPBadge, .ignore-header'
const ZERO_WIDTH = /[\u200b-\u200d\u2060\ufeff]/g

function headingText(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement
  clone.querySelectorAll(IGNORE).forEach((n) => n.remove())
  return (clone.textContent ?? '').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim()
}

/** html 上的 scroll-padding-top（导航高度 + 16px） */
function readScrollPadding(): number {
  const value = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
  return Number.isFinite(value) ? value : 76
}

export function useToc(selector = TOC_SELECTOR) {
  const items = shallowRef<TocItem[]>([])
  const activeId = ref('')
  const { y } = useScrollState()

  let headings: HTMLElement[] = []
  /** 点目录跳过去时，标题停在离顶部这么远的地方 */
  let landing = 76
  /**
   * 标题的上边滚到离顶部这么近，就算读到了这一节。
   * 除了点目录，VitePress 自己也会滚到标题（正文里的 # 锚点、带 # 的网址），
   * 停的位置是 config 的 scrollOffset（默认 134），所以取两者里大的那个。
   */
  let line = 80
  /** 点目录后滚动的目标位置。滚动过程中固定高亮被点的那一项，不让中间经过的小节一闪而过 */
  let pinnedTop: number | null = null
  let pinTimer: ReturnType<typeof setTimeout> | undefined

  function unpin() {
    pinnedTop = null
    clearTimeout(pinTimer)
    window.removeEventListener('scrollend', release)
  }

  /** 滚动停下：停在目标位置就保持被点的那一项；中途被用户自己滚走了就按位置重新算 */
  function release() {
    if (pinnedTop === null) return
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const arrived = Math.abs(window.scrollY - Math.min(pinnedTop, maxTop)) < 4
    unpin()
    if (!arrived) update()
  }

  function collect() {
    landing = readScrollPadding()
    line = Math.max(landing, getScrollOffset()) + 4
    const found: HTMLElement[] = []
    const list: TocItem[] = []
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      const text = el.id ? headingText(el) : ''
      if (!text) continue
      found.push(el)
      list.push({ id: el.id, text, level: Number(el.tagName.slice(1)) })
    }
    headings = found
    items.value = list
    unpin()
    update()
  }

  /** 当前小节：最后一个上边已经滚过 line 的标题；滚到页面底部时取最后一个露出来的标题 */
  function update() {
    if (pinnedTop !== null) return
    const viewH = window.innerHeight
    const docH = document.documentElement.scrollHeight
    const atBottom = docH > viewH + 2 && window.scrollY + viewH >= docH - 2
    let current = ''
    for (const el of headings) {
      const rect = el.getBoundingClientRect()
      // 收起的 <details> 里的标题没有尺寸，跳过
      if (!rect.width && !rect.height) continue
      if (rect.top <= line || (atBottom && rect.top < viewH)) current = el.id
      else break
    }
    activeId.value = current
  }

  function scrollToHeading(id: string) {
    const el = document.getElementById(id)
    if (!el) return
    const reduce = prefersReducedMotion()
    const top = Math.max(0, Math.round(window.scrollY + el.getBoundingClientRect().top - landing))
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    // replaceState：不额外增加历史记录，也保留 VitePress 存在 state 里的滚动位置
    history.replaceState(history.state, '', '#' + encodeURIComponent(id))
    unpin()
    activeId.value = id
    // 让键盘用户接着从这个标题往下读（标题自带 tabindex="-1"）
    el.focus({ preventScroll: true })
    if (Math.abs(Math.min(top, maxTop) - window.scrollY) < 1) return

    pinnedTop = top
    window.addEventListener('scrollend', release, { once: true })
    // 不支持 scrollend 的浏览器靠定时器收尾；支持的也留一个兜底，防止事件没来
    pinTimer = setTimeout(release, reduce ? 100 : 'onscrollend' in window ? 3000 : 1000)
    window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' })
  }

  onMounted(collect)
  onContentUpdated(collect)
  watch(y, update)
  onBeforeUnmount(unpin)

  return { items, activeId, scrollToHeading }
}
