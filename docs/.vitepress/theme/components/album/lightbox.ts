/*
 * 点照片看大图：PhotoSwipe 5，左右滑动换照片，双指或双击放大，下面显示说明。
 * 第一次点开时才下载 PhotoSwipe 的代码和样式；样式用 ?inline 读成文字再写进 <head>，
 * 不进全站共用的样式文件（VitePress 会把组件里的样式都合进一个文件，每个页面都要下载）。
 * 开了「减少动态效果」时 PhotoSwipe 自己会去掉放大缩小的动画。
 *
 * PhotoSwipe 自己的样式和即刻的看大图共用一个 <style id="blog-photoswipe-css">（底色、焦点框、计数），
 * 谁先打开谁写进去，两边看起来一样；改的话两边一起改。相册自己的照片说明另放在 album-lightbox-css 里。
 */
import type PhotoSwipe from 'photoswipe'

/** 和即刻共用的 PhotoSwipe 样式 */
const SHARED_STYLE_ID = 'blog-photoswipe-css'
const SHARED_EXTRA =
  '.pswp { --pswp-bg: #1a0b13; --pswp-placeholder-bg: #2b1622; } .pswp__button:focus-visible { outline: 2px solid #ee90b1; outline-offset: -4px; } .pswp__counter { font-variant-numeric: tabular-nums; }'
/** 只有相册用的：照片说明 */
const ALBUM_STYLE_ID = 'album-lightbox-css'

function addStyle(id: string, css: string) {
  if (document.getElementById(id)) return
  const s = document.createElement('style')
  s.id = id
  s.textContent = css
  document.head.appendChild(s)
}

export interface LightboxPhoto {
  /** 已经能直接用的地址（含网站前缀或 blob:） */
  src: string
  thumb: string
  width: number
  height: number
  caption?: string
  date?: string
}

type PhotoSwipeClass = typeof import('photoswipe').default

let loader: Promise<PhotoSwipeClass> | null = null

/*
 * 手机上习惯按返回键关掉大图。打开时在浏览历史里加一条（地址不变），按返回只关大图、不离开这一页；
 * 用别的办法关掉（Esc、点叉、下滑）时把这一条退掉，浏览历史和打开前一样。
 * VitePress 每次「返回」「前进」都会重新显示这一页，滚到那一条历史记着的位置（没记就回顶部），
 * 而且它的监听总在前面、拦不住，所以打开前把现在滚到的位置记进这两条历史里，它就停在原地。
 */
const MARK = 'albumLightbox'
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

function bindBackButton(pswp: PhotoSwipe) {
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

async function load(): Promise<PhotoSwipeClass> {
  const [{ default: PhotoSwipe }, { default: baseCss }, { default: albumCss }] = await Promise.all([
    import('photoswipe'),
    import('photoswipe/style.css?inline'),
    import('./lightbox.css?inline')
  ])
  addStyle(SHARED_STYLE_ID, baseCss + SHARED_EXTRA)
  addStyle(ALBUM_STYLE_ID, albumCss)
  return PhotoSwipe
}

/** 先下载好（例如鼠标移到照片上时），点开时就不用等 */
export function preloadLightbox() {
  if (typeof window === 'undefined') return
  loader ??= load().catch((e) => {
    loader = null
    throw e
  })
  loader.catch(() => {})
}

/**
 * 打开大图。thumbOf(i) 返回第 i 张的缩略图元素，用来从缩略图的位置放大出来、关掉时缩回去；
 * 缩略图不在屏幕上时返回 null，改成淡入淡出。
 */
export async function openLightbox(
  photos: LightboxPhoto[],
  index: number,
  thumbOf: (i: number) => HTMLElement | null | undefined
): Promise<PhotoSwipe> {
  preloadLightbox()
  const PhotoSwipe = await loader!
  const pswp = new PhotoSwipe({
    dataSource: photos.map((p) => ({ src: p.src, msrc: p.thumb, width: p.width || 1600, height: p.height || 1067, alt: p.caption || '' })),
    index,
    bgOpacity: 0.94,
    // 最后一张往后滑不回到第一张，看得出到头了
    loop: false,
    // 下面留出说明的位置
    paddingFn: (viewport) => (viewport.x < 640 ? { top: 52, bottom: 88, left: 0, right: 0 } : { top: 56, bottom: 96, left: 64, right: 64 }),
    closeTitle: '关闭',
    zoomTitle: '放大 / 缩小',
    arrowPrevTitle: '上一张',
    arrowNextTitle: '下一张',
    errorMsg: '这张照片没能加载出来，检查一下网络再试试',
    indexIndicatorSep: ' / '
  })

  pswp.addFilter('thumbEl', (el, _data, i) => {
    const t = thumbOf(i)
    if (!t) return el
    const r = t.getBoundingClientRect()
    return r.bottom > 0 && r.top < window.innerHeight ? t : (null as unknown as HTMLElement)
  })

  pswp.on('uiRegister', () => {
    pswp.ui?.registerElement({
      name: 'album-caption',
      order: 9,
      isButton: false,
      appendTo: 'root',
      onInit: (el, ps) => {
        const update = () => {
          const p = photos[ps.currIndex]
          el.textContent = ''
          if (p?.caption) {
            const text = document.createElement('span')
            text.textContent = p.caption
            el.appendChild(text)
          }
          if (p?.date) {
            const date = document.createElement('time')
            date.className = 'pswp__album-date'
            date.dateTime = p.date
            date.textContent = p.date
            el.appendChild(date)
          }
          el.hidden = !p?.caption && !p?.date
        }
        ps.on('change', update)
        update()
      }
    })
  })

  pswp.init()
  bindBackButton(pswp)
  return pswp
}
