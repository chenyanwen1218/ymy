/*
 * 点照片看大图（PhotoSwipe）：能左右滑着看同一条即刻里的其他照片，双指或双击放大，Esc 或下滑关闭。
 * 这个文件只在第一次点照片时才下载（import('./lightbox')），PhotoSwipe 的样式也跟着它走，不进全站的样式文件。
 */
import PhotoSwipe, { type SlideData } from 'photoswipe'
import css from 'photoswipe/style.css?inline'
import { bindBackButton } from '../../composables/lightboxHistory'

/** 相册也用 PhotoSwipe：两边用同一个 id，样式只插一次 */
const STYLE_ID = 'blog-photoswipe-css'

/** 背景用深莓色，和网站的深色模式一个色系；按钮的焦点框用主题色 */
const EXTRA = `
.pswp { --pswp-bg: #1a0b13; --pswp-placeholder-bg: #2b1622; }
.pswp__button:focus-visible { outline: 2px solid #ee90b1; outline-offset: -4px; }
.pswp__counter { font-variant-numeric: tabular-nums; }
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = css + EXTRA
  document.head.appendChild(style)
}

export interface LightboxItem {
  /** 大图地址（已经带上网站前缀） */
  src: string
  /** 小图地址，大图加载出来之前先显示它 */
  thumb: string
  width: number
  height: number
  /** 列表里对应的那个方格，打开和关闭时从它放大、缩回它 */
  element?: HTMLElement
  alt?: string
}

/** 打开大图，从第 index 张开始 */
export function openLightbox(items: LightboxItem[], index: number) {
  ensureStyle()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const dataSource: SlideData[] = items.map((it) => ({
    src: it.src,
    msrc: it.thumb,
    width: it.width,
    height: it.height,
    element: it.element,
    alt: it.alt ?? '',
    // 列表里的方格是裁过的（object-fit: cover），放大动画按裁剪后的样子算
    thumbCropped: true
  }))
  const pswp = new PhotoSwipe({
    dataSource,
    index,
    bgOpacity: 0.94,
    showHideAnimationType: reduce ? 'none' : 'zoom',
    showAnimationDuration: reduce ? 0 : 300,
    hideAnimationDuration: reduce ? 0 : 300,
    closeTitle: '关闭（Esc）',
    zoomTitle: '放大 / 缩小',
    arrowPrevTitle: '上一张',
    arrowNextTitle: '下一张',
    errorMsg: '这张照片没有加载出来',
    indexIndicatorSep: ' / ',
    padding: { top: 20, bottom: 20, left: 12, right: 12 }
  })
  pswp.init()
  // 手机上按返回键只关大图，不离开即刻页
  bindBackButton(pswp)
}
