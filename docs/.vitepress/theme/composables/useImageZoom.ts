/* 点图放大。接口固定，由文章页模块实现。 */
import { onBeforeUnmount, onMounted } from 'vue'
import { onContentUpdated } from 'vitepress'
import type { Zoom } from 'medium-zoom'

/** medium-zoom 只在浏览器里按需加载一次，所有调用共用 */
let loader: Promise<typeof import('medium-zoom')> | undefined

/**
 * 构建时 Vite 会把很小的 SVG 直接写进网页（data: 地址）。medium-zoom 靠地址是否以 .svg 结尾认出矢量图，
 * 认出来的放大到铺满屏幕；认不出来时 Chrome 按默认宽度 300 计算，点了不会变大。
 * 在地址后面加上 #.svg：# 后面的部分不影响图片内容，只是让 medium-zoom 认出这是矢量图。
 */
function markInlineSvg(img: HTMLImageElement) {
  const src = img.getAttribute('src') ?? ''
  if (src.startsWith('data:image/svg+xml') && !src.endsWith('#.svg')) img.setAttribute('src', `${src}#.svg`)
}

/**
 * 在组件 setup 里调用：正文内容每次更新后，给匹配的图片加上点击放大。
 * 被链接包住的图片不处理（点击应该打开链接）。
 * 遮罩用页面底色 var(--blog-bg)，切换明暗时自动跟着变；层级写在 styles/post.css。
 * @param selector 图片选择器
 */
export function useImageZoom(selector = '.vp-doc img'): void {
  let zoom: Zoom | undefined
  let alive = true

  async function bind() {
    const { default: mediumZoom } = await (loader ??= import('medium-zoom'))
    if (!alive) return
    zoom ??= mediumZoom({ margin: 24, background: 'var(--blog-bg)' })
    zoom.detach()
    const images = Array.from(document.querySelectorAll<HTMLImageElement>(selector)).filter(
      (img) => !img.closest('a')
    )
    images.forEach(markInlineSvg)
    if (images.length) zoom.attach(images)
  }

  function refresh() {
    bind().catch((err) => {
      // 脚本没加载成功（比如断网）时图片照常显示，只是不能放大；下次换页再试
      loader = undefined
      if (import.meta.env.DEV) console.warn('[blog] 点图放大加载失败', err)
    })
  }

  onMounted(refresh)
  onContentUpdated(refresh)
  onBeforeUnmount(() => {
    alive = false
    zoom?.detach()
    zoom = undefined
  })
}
