/*
 * 全屏看手写、全屏画手写时按手机的返回键（iPad 上从左边缘往右滑也是）：只关掉全屏，不离开这一页
 * （和相册、即刻看大图一样，做法见 composables/lightboxHistory.ts）。
 * 打开时在浏览历史里加一条（地址不变）；用别的办法关掉（Esc、点叉、「完成」）时把这一条退掉，浏览历史和打开前一样。
 *
 * 退掉这一条时 VitePress 会当成换了一页，重新加载这一页：第一次换页时它还会把整篇正文重新画一遍
 * （打开文章时用的是精简版的页面代码，第一次换页时换成完整版），手写页跟着重新挂一遍，揭开的胶带和焦点都没了。
 * 所以离开这一条的那一次，用 VitePress 的 router.onBeforePageLoad 告诉它不用加载（地址本来就没变）。
 */
import type { Router } from 'vitepress'

const MARK = 'blogInkZoom'
let openCount = 0
let guarded = false
/** 接下来的那次「返回」是离开我们加的那一条（VitePress 不用重新加载） */
let onOurEntry = false

type HistoryState = Record<string, unknown> | null

/** VitePress 的 popstate 监听在我们前面，它处理完了这里再把标记清掉 */
function clearAfterPop() {
  window.addEventListener('popstate', () => (onOurEntry = false), { once: true })
}

/** 关掉之后又按「前进」，回到了打开时加的那一条：不重新打开，再退回去 */
function guardForward() {
  if (guarded) return
  guarded = true
  window.addEventListener('popstate', (e) => {
    if (!openCount && (e.state as HistoryState)?.[MARK]) {
      onOurEntry = true
      clearAfterPop()
      history.back()
    }
  })
}

const hooked = new WeakSet<Router>()

function hookRouter(router: Router | undefined) {
  if (!router || hooked.has(router)) return
  hooked.add(router)
  const prev = router.onBeforePageLoad
  router.onBeforePageLoad = (href: string) => {
    // 离开我们加的那一条，或者按「前进」回到了它（马上会退回去）；
    // 只有要去的就是现在显示着的这一页时才不加载（开着全屏时换到了别的页面，再按返回回来，照常加载）
    const ours = onOurEntry || !!(history.state as HistoryState)?.[MARK]
    onOurEntry = false
    let samePage = false
    try {
      samePage = new URL(href, 'http://a.com').pathname === router.route.path
    } catch {}
    if (ours && samePage) return false
    return prev?.(href)
  }
}

/**
 * 打开全屏时调用：按返回键时调用 close。router 是 VitePress 的 useRouter()，没有也能用（只是退回时页面会重新加载）。
 * 返回一个函数，用别的办法关掉时调用它：默认把加的那一条历史退掉；
 * 传 false 只解除监听、不动历史（例如页面正在跳走，这时不能再退一步）
 */
export function bindBackButton(close: () => void, router?: Router): (goBack?: boolean) => void {
  guardForward()
  hookRouter(router)
  let pushed = false
  try {
    const scrollPosition = window.scrollY
    const state = history.state as HistoryState
    // 记下滚动位置（VitePress 退回时滚到这里）。写作台用 hash 切换页面，那些历史记录的 state 是 null，
    // VitePress 不管它们；保持 null，不然以后前进后退到那一条时 VitePress 会重新加载写作台
    if (state !== null) history.replaceState({ ...state, scrollPosition }, '')
    history.pushState({ [MARK]: true, scrollPosition }, '')
    pushed = true
    onOurEntry = true
  } catch {}
  openCount++
  let released = false
  function release() {
    if (released) return
    released = true
    openCount--
    window.removeEventListener('popstate', onPop)
  }
  // 按了返回：加的那一条已经退掉了，只关全屏
  function onPop() {
    pushed = false
    onOurEntry = false
    release()
    close()
  }
  window.addEventListener('popstate', onPop)
  return (goBack = true) => {
    release()
    if (goBack && pushed && (history.state as HistoryState)?.[MARK]) {
      clearAfterPop()
      history.back()
    } else onOurEntry = false
    pushed = false
  }
}
