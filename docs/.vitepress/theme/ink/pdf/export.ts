/*
 * 导出 PDF：把笔记本的一页页（连同背景图、笔迹）画成图，包成一个 PDF，页签、目录的链接也带上，
 * 这样导出的 PDF 在别的笔记软件里（GoodNotes 之类）还是能点着跳页。
 * 不依赖 PDF 库，自己写 PDF 文件（每页一张 JPEG 加链接）。
 *
 * 现在是占位，「PDF 导出」模块来实现。函数名和参数是定好的，笔记本按这个来调，不要改。
 * 只在浏览器里用。
 */
import type { InkDoc, InkImageResolver } from '../types'

export interface PdfPageInput {
  /** 这一页的 id（别的页的 links.page 指向它） */
  id: string
  doc: InkDoc
}

export interface ExportPdfOptions {
  title?: string
  /** 把背景图（导入的 PDF 页面）画进去，默认 true。图在这台设备上找不到的页，就只有纸的颜色 */
  includeBackground?: boolean
  /** 每页位图的宽（像素，默认 1600） */
  imageWidth?: number
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

/**
 * 导出成 PDF 文件的内容。pages 按页的顺序；doc.links 里 page 指向的 id 在 pages 里找，
 * 找得到的做成 PDF 内部链接，找不到的丢掉；url 的做成网址链接。
 * resolveImage：页面里插的图片和背景图（local:<名字>）都从它来
 */
export async function exportPdf(pages: PdfPageInput[], resolveImage: InkImageResolver, opts: ExportPdfOptions = {}): Promise<Blob> {
  void pages
  void resolveImage
  void opts
  throw new Error('导出 PDF 还没做好。')
}
