/*
 * 下载 pdf.js：只在第一次导入 PDF 时动态引入，平时不进任何页面。
 * 用 legacy 版本（老一点的 Safari 也能跑）。worker 是单独的文件，构建时 Vite 把它当成普通文件放进 assets，
 * 只在这里用到它的地址时才去下载。
 * 浏览器开不了 Worker 时（安全策略、Safari 的毛病），pdf.js 自己会改在主线程里跑（会 import 同一个 worker 文件），慢一点但能用。
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Pdfjs = any

let loading: Promise<Pdfjs> | null = null

export function loadPdfjs(): Promise<Pdfjs> {
  loading ??= (async () => {
    const [lib, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.min.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
    ])
    const pdfjs = (lib as Pdfjs).default?.getDocument ? (lib as Pdfjs).default : lib
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = (worker as { default: string }).default
    return pdfjs
  })().catch((e) => {
    // 网断了之类：下次再试
    loading = null
    throw e
  })
  return loading
}
