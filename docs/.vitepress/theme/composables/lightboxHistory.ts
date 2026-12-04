/*
 * 看大图（PhotoSwipe）时按手机的返回键：只关大图，不离开这一页。相册和即刻共用。
 *
 * 打开时在浏览历史里加一条（地址不变），按返回只关大图；用别的办法关掉（Esc、点叉、下滑）时把这一条退掉，
 * 浏览历史和打开前一样。
 * VitePress 每次「返回」「前进」都会重新显示这一页，滚到那一条历史记着的位置（没记就回顶部），
 * 而且它的监听总在前面、拦不住，所以打开前把现在滚到的位置记进这两条历史里，它就停在原地。
 */
import type PhotoSwipe from 'photoswipe'

const MARK = 'blogLightbox'
let isOpen = false
let guarded = false

type HistoryState = Record<string, unknown> | null

/** 关掉大图以后又按「前进」，回到了打开时加的那一条：不重新打开，再退回去 */
function guardForward() {
  if (guarded) return
  guarded = true
  window.addEventListener('popstate', (e) => {
    if (!isOpen && (e.state as HistoryState)?.[MARK]) history.back()
  })
}

/** 在 pswp.init() 之后调用 */
export function bindBackButton(pswp: PhotoSwipe) {
  guardForward()
  let pushed = false
  try {
    const scrollPosition = window.scrollY
    history.replaceState({ ...((history.state as HistoryState) ?? {}), scrollPosition }, '')
    history.pushState({ [MARK]: true, scrollPosition }, '')
    pushed = true
  } catch {}
  // 按了返回：加的那一条已经退掉了，只关大图
  const onPop = () => {
    pushed = false
    pswp.close()
  }
  window.addEventListener('popstate', onPop)
  pswp.on('close', () => {
    window.removeEventListener('popstate', onPop)
    if (pushed && (history.state as HistoryState)?.[MARK]) {
      pushed = false
      history.back()
    }
  })
  pswp.on('destroy', () => {
    window.removeEventListener('popstate', onPop)
    isOpen = false
  })
  isOpen = true
}
