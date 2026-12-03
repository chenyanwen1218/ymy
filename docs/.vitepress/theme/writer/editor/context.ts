/* 编辑器组件和各个节点视图之间共用的东西（provide / inject） */
import type { InjectionKey } from 'vue'

export interface MathEditRequest {
  /** 公式节点在文档里的位置 */
  pos: number
  latex: string
  display: boolean
  anchor: HTMLElement
}

export interface WriterEditorContext {
  /** 文章里的图片地址 → 浏览器能显示的地址 */
  resolveImage: (src: string) => string
  /** 能不能插图（父组件传了 upload-image） */
  canUpload: () => boolean
  /** 在编辑器里显示一条提示 */
  notify: (message: string, kind?: 'error' | 'info') => void
  /** 打开公式编辑框 */
  editMath: (req: MathEditRequest) => void
  /** 编辑器的根元素（浮层放在这里面，才能用上 --wr-* 颜色） */
  root: () => HTMLElement | null
}

export const WR_CONTEXT: InjectionKey<WriterEditorContext> = Symbol('wr-editor')
