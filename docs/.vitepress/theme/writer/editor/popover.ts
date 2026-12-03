/* 浮层定位：用 @floating-ui/dom，贴着参照物显示，放不下就翻到另一边，始终留在屏幕里 */
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
  type Placement,
  type ReferenceElement,
} from '@floating-ui/dom'

export interface FloatOptions {
  placement?: Placement
  /** 和参照物之间的距离 */
  gap?: number
  /** 最高多少像素（超出滚动） */
  maxHeight?: number
}

/** 开始跟随定位，返回停止跟随的函数 */
export function floatAt(reference: ReferenceElement, floating: HTMLElement, opts: FloatOptions = {}): () => void {
  floating.style.position = 'fixed'
  floating.style.left = '0px'
  floating.style.top = '0px'
  const update = () => {
    computePosition(reference, floating, {
      strategy: 'fixed',
      placement: opts.placement ?? 'bottom-start',
      middleware: [
        offset(opts.gap ?? 6),
        flip({ padding: 8 }),
        shift({ padding: 8 }),
        size({
          padding: 8,
          apply({ availableHeight, availableWidth, elements }) {
            elements.floating.style.maxHeight = `${Math.max(120, Math.min(opts.maxHeight ?? 420, availableHeight))}px`
            elements.floating.style.maxWidth = `${Math.max(180, availableWidth)}px`
          },
        }),
      ],
    }).then(({ x, y }) => {
      floating.style.left = `${Math.round(x)}px`
      floating.style.top = `${Math.round(y)}px`
    })
  }
  return autoUpdate(reference, floating, update)
}

/** 点浮层外面时调用 onOutside（参照物本身不算外面） */
export function onPointerOutside(elements: () => (Element | null | undefined)[], onOutside: () => void): () => void {
  const handler = (e: PointerEvent) => {
    const target = e.target as Node | null
    if (!target) return
    if (elements().some((el) => el && el.contains(target))) return
    onOutside()
  }
  document.addEventListener('pointerdown', handler, true)
  return () => document.removeEventListener('pointerdown', handler, true)
}
