/* 不蒜子访问量。接口固定，由访问量模块实现具体请求。 */
import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { inBrowser, useData, useRoute } from 'vitepress'
import type { ThemeConfig } from '../types'

export interface BusuanziCounts {
  /** 全站访问量 */
  sitePv: Ref<number | null>
  /** 全站访客数 */
  siteUv: Ref<number | null>
  /** 当前页面阅读量 */
  pagePv: Ref<number | null>
  /** 请求失败（被拦截、超时）。数字为 null 且 failed 为 false 表示还在加载 */
  failed: Ref<boolean>
}

const sitePv = ref<number | null>(null)
const siteUv = ref<number | null>(null)
const pagePv = ref<number | null>(null)
const failed = ref(false)

/**
 * 读取计数。显示规则：数字不为 null 就显示数字；还在加载时显示 “…”；failed 为 true 时整项隐藏。
 * blog.config.ts 里 busuanzi 为 false 时不要显示这些项。
 */
export function useBusuanzi(): BusuanziCounts {
  return { sitePv, siteUv, pagePv, failed }
}

const API = 'https://busuanzi.ibruce.info/busuanzi'
/** 超过这个时间还没有回调就算失败（之后如果回调来了，照样填上数字） */
const TIMEOUT = 8000

interface BusuanziResult {
  site_uv?: number
  site_pv?: number
  page_pv?: number
  version?: number
}

type CallbackHost = Record<string, ((data: BusuanziResult) => void) | undefined>

function toCount(value: unknown): number | null {
  const n = Number(value)
  return value != null && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
}

/** 正在进行的请求的清理函数，同一时间只保留一个请求 */
let cancelPending: (() => void) | null = null

/**
 * 用 JSONP 请求一次计数（不用官方脚本，它只会往固定 id 的元素里填数字）。
 *
 * 不蒜子按请求头里的 Referer 区分页面。浏览器默认的引用策略 strict-origin-when-cross-origin
 * 对跨域请求只发送域名，所有页面的阅读量都会算到首页头上；所以给这个 script 单独设置
 * no-referrer-when-downgrade，让它带上完整网址（https 页面请求 https 接口，不算降级）。
 */
function request() {
  cancelPending?.()

  const callbackName = `BusuanziCallback_${Math.floor(Math.random() * 1099511627776)}`
  const host = window as unknown as CallbackHost
  const script = document.createElement('script')
  let settled = false
  let timer = 0

  const cleanup = () => {
    window.clearTimeout(timer)
    script.onload = null
    script.onerror = null
    script.remove()
    delete host[callbackName]
    if (cancelPending === cleanup) cancelPending = null
  }
  const fail = () => {
    if (settled) return
    settled = true
    failed.value = true
  }

  host[callbackName] = (data) => {
    const counts = [toCount(data?.site_pv), toCount(data?.site_uv), toCount(data?.page_pv)]
    if (counts.some((n) => n !== null)) {
      ;[sitePv.value, siteUv.value, pagePv.value] = counts
      failed.value = false
    } else {
      failed.value = true
    }
    settled = true
    cleanup()
  }
  // 被拦截或网络错误
  script.onerror = () => {
    fail()
    cleanup()
  }
  // 脚本执行完了却没有调用回调（返回的内容不对），也算失败
  script.onload = () => {
    fail()
    cleanup()
  }
  timer = window.setTimeout(fail, TIMEOUT)

  script.referrerPolicy = 'no-referrer-when-downgrade'
  script.async = true
  script.src = `${API}?jsonpCallback=${callbackName}`
  cancelPending = cleanup
  document.head.appendChild(script)
}

/** 在 Layout 的 setup 里调用一次：负责首次加载和每次换页后的请求 */
export function setupBusuanzi(): void {
  // 构建时的服务端渲染里什么都不做
  if (!inBrowser) return

  const { theme, frontmatter } = useData<ThemeConfig>()
  const route = useRoute()
  let deferred = 0
  // 写作台（layout: writer）不统计访问量
  const counted = () => theme.value.busuanzi && frontmatter.value.layout !== 'writer'

  // 等地址栏变成新页面的地址再发：VitePress 换页时会先改地址再改 route.path，
  // 改完之后还可能在 nextTick 里用 replaceState 修正一次地址，所以放到下一个任务里发。
  const send = () => {
    window.clearTimeout(deferred)
    deferred = window.setTimeout(() => {
      if (counted()) request()
    }, 0)
  }

  onMounted(send)

  watch(
    () => route.path,
    () => {
      if (!counted()) return
      // page_pv 按页面算，换页后先显示 “…”
      pagePv.value = null
      send()
    }
  )

  onUnmounted(() => {
    window.clearTimeout(deferred)
    cancelPending?.()
  })
}
