/*
 * 文章里插的手写页：Markdown 里写的是 ![手写](/ink/drawings/<名字>.webp)（整页的位图，RSS 和不开脚本时看到的就是它），
 * 打开文章后把这些图片换成 InkViewer（矢量的、胶带能揭开、能全屏放大）。
 *
 * 在文章页组件的 setup 里调用。正文每次更新（换文章、热更新）后找一遍，只在浏览器里、页面挂好之后才换，不影响服务端渲染的对比。
 * 原来的 <img> 留在原处只是藏起来，InkViewer 放在它后面：Vue 管着的那些节点一个都不动，换文章时卸载干净。
 * 位图的宽高就是页面的比例：等图片加载出来（文章里的图片是懒加载的，快滚到时才加载）拿到原始宽高再换。
 */
import { getCurrentInstance, h, onBeforeUnmount, onMounted, render, type AppContext, type Component } from 'vue'
import { onContentUpdated, withBase } from 'vitepress'
import { INK_DRAWINGS } from '../ink/types'

/** InkViewer 按需加载：没有手写页的文章不用下载它 */
let loader: Promise<Component> | undefined

interface Figure {
  img: HTMLImageElement
  host: HTMLElement
}

/** /ymy/ink/drawings/k3j9x2ab.webp → { id: 'k3j9x2ab', ext: 'webp' } */
function drawingOf(src: string | null, prefix: string): { id: string; ext: string } | null {
  if (!src) return null
  const path = src.replace(/[?#].*$/, '')
  if (!path.startsWith(prefix)) return null
  const m = /^([a-z0-9][a-z0-9-]*)\.(webp|jpg|png)$/.exec(path.slice(prefix.length))
  return m ? { id: m[1], ext: m[2] } : null
}

/** 等图片加载出来，拿原始宽高；加载失败返回 null */
function naturalSize(img: HTMLImageElement): Promise<{ width: number; height: number } | null> {
  const read = () => (img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null)
  if (img.complete) return Promise.resolve(read())
  return new Promise((resolve) => {
    const done = () => {
      img.removeEventListener('load', done)
      img.removeEventListener('error', done)
      resolve(read())
    }
    img.addEventListener('load', done)
    img.addEventListener('error', done)
  })
}

/**
 * @param selector 正文所在的元素
 */
export function useInkFigures(selector = '.blog-post-article .vp-doc'): void {
  const appContext: AppContext | null = getCurrentInstance()?.appContext ?? null
  const figures: Figure[] = []
  let alive = true

  function restore(img: HTMLImageElement) {
    for (const k of ['display', 'max-height', 'width', 'max-width']) img.style.removeProperty(k)
    delete img.dataset.ink
  }

  function unmount(f: Figure) {
    render(null, f.host)
    f.host.remove()
    if (f.img.isConnected) restore(f.img)
  }

  async function mount(img: HTMLImageElement, drawing: { id: string; ext: string }) {
    const size = await naturalSize(img)
    let Viewer: Component
    try {
      Viewer = await (loader ??= import('../ink/viewer/InkViewer.vue').then((m) => m.default as Component))
    } catch (err) {
      // 断网之类：图片照常显示，下次换页再试
      loader = undefined
      if (import.meta.env.DEV) console.warn('[blog] 手写展示加载失败', err)
      restore(img)
      return
    }
    if (!alive || !img.isConnected || !size) {
      restore(img)
      return
    }
    const host = document.createElement('div')
    host.className = 'ink-figure'
    host.style.margin = '18px 0'
    img.after(host)
    const vnode = h(Viewer, {
      svg: `${INK_DRAWINGS}/${drawing.id}.svg`,
      preview: `${INK_DRAWINGS}/${drawing.id}.${drawing.ext}`,
      width: size.width,
      height: size.height,
      alt: img.getAttribute('alt')?.trim() || '手写'
    })
    // 用文章页所在的应用的上下文，InkViewer 里能用 VitePress 的东西
    vnode.appContext = appContext
    render(vnode, host)
    img.style.display = 'none'
    img.dataset.ink = 'done'
    figures.push({ img, host })
  }

  function scan() {
    // 换了文章：上一篇的手写页已经不在页面上了，卸载掉
    for (let i = figures.length - 1; i >= 0; i--) {
      if (!figures[i].img.isConnected || !figures[i].host.isConnected) {
        unmount(figures[i])
        figures.splice(i, 1)
      }
    }
    const prefix = withBase(INK_DRAWINGS + '/')
    for (const img of document.querySelectorAll<HTMLImageElement>(`${selector} img`)) {
      // 已经换过的、InkViewer 自己的位图、被链接包住的（点了应该打开链接）不管
      if (img.dataset.ink || img.closest('a') || img.closest('.ink-figure, .ink-viewer')) continue
      const drawing = drawingOf(img.getAttribute('src'), prefix)
      if (!drawing) continue
      img.dataset.ink = 'pending'
      // 换上去之前先按手写展示的大小显示（竖着的页最多和屏幕差不多高），换的时候不跳
      img.style.maxHeight = '86vh'
      img.style.width = 'auto'
      img.style.maxWidth = '100%'
      void mount(img, drawing)
    }
  }

  onMounted(scan)
  onContentUpdated(scan)
  onBeforeUnmount(() => {
    alive = false
    for (const f of figures) unmount(f)
    figures.length = 0
  })
}
