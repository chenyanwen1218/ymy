/* 用 KaTeX 把公式源码变成 HTML。博客上是 MathJax 渲染的，个别写法显示可能略有不同 */
import katex from 'katex'
/*
 * VitePress 会把所有 CSS 合成一个文件，每个页面都加载。KaTeX 的样式只有写作台用得到，
 * 所以作为字符串引入，第一次显示公式时再放进页面（字体文件照常打包）
 */
import katexCss from 'katex/dist/katex.min.css?inline'

let cssReady = false
function ensureCss() {
  if (cssReady || typeof document === 'undefined') return
  cssReady = true
  const style = document.createElement('style')
  style.setAttribute('data-wr-katex', '')
  style.textContent = katexCss
  document.head.appendChild(style)
}

const cache = new Map<string, string>()

export function renderMath(latex: string, display: boolean): string {
  ensureCss()
  const key = (display ? 'D' : 'I') + latex
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  let html: string
  try {
    html = katex.renderToString(latex, {
      displayMode: display,
      throwOnError: false,
      // 公式里写中文之类 KaTeX 会在控制台警告，博客（MathJax）能显示，这里不用管
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    })
  } catch (err) {
    const div = document.createElement('div')
    div.textContent = String((err as Error)?.message ?? err)
    html = `<span class="wr-math-error">${div.innerHTML}</span>`
  }
  if (cache.size > 500) cache.clear()
  cache.set(key, html)
  return html
}
