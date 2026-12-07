/*
 * 导入 PDF：把一个 PDF 的每一页变成一张背景图，并读出页面上能点的区域（页签、目录）。
 * 用 pdfjs-dist（装的是 4.10.38，用它的 legacy 版本，老一点的 Safari 也能用）；
 * 它的代码和 worker 有 1.7 MB，所以只在点「导入 PDF」时才下载（动态 import），平时不会进任何页面。
 *
 * 现在是占位，「PDF 导入」模块来实现。函数名和参数是定好的，笔记本按这个来调，不要改。
 * 只在浏览器里用。
 */

/** 页面上一块能点的区域（页面单位，宽度按 1000 算，左上角为原点） */
export interface ImportedLink {
  x: number
  y: number
  width: number
  height: number
  /** 跳到 PDF 的第几页（从 0 开始）；PDF 里指向别处的目标认不出来就不写，整块丢掉 */
  toIndex?: number
  /** 打开的网址（只认 http、https） */
  url?: string
}

export interface ImportedPdfPage {
  /** 第几页，从 0 开始 */
  index: number
  /** 页面大小（页面单位）：宽 1000，高按这一页的比例 */
  width: number
  height: number
  /** 这一页画出来的图 */
  background: Blob
  backgroundExt: 'webp' | 'jpg'
  /** 图的内容算出来的名字（小写字母、数字，最长 40 个字），内容相同的页名字相同，放进背景图存放处时共用一张 */
  backgroundKey: string
  /** 背景图的像素大小 */
  backgroundWidth: number
  backgroundHeight: number
  /** 页面的主色 '#rrggbb'（拿整页平均出来的，偏向大面积的底色）：背景图没了、没发布时，纸就是这个颜色 */
  color: string
  links: ImportedLink[]
}

export interface ImportedPdf {
  /** 文件名去掉 .pdf，或者 PDF 自己写的标题 */
  title: string
  pages: ImportedPdfPage[]
}

export interface ImportPdfOptions {
  /** 进度：处理完几页 / 一共几页 */
  onProgress?: (done: number, total: number) => void
  /** 随时可以取消；取消了抛出 DOMException('AbortError') */
  signal?: AbortSignal
  /** 最多导入多少页，超过的话抛出带中文说明的 Error（默认 200） */
  maxPages?: number
  /** 背景图的宽（像素，默认 1400）；高按比例。手机、iPad 上画布有大小限制，不要太大 */
  backgroundWidth?: number
}

/**
 * 读一个 PDF。文件不是 PDF、加了密码、坏了的时候抛出 Error，message 是给人看的中文。
 * 一页一页处理，不把整个 PDF 的图都放在内存里（iPad 内存小）：每页画好以后转成 WebP（Safari 存不了就用 JPEG）再放进结果。
 */
export async function importPdf(file: Blob, name = 'PDF', opts: ImportPdfOptions = {}): Promise<ImportedPdf> {
  void file
  void name
  void opts
  throw new Error('导入 PDF 还没做好。')
}
