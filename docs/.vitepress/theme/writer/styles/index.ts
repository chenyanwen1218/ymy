/*
 * 写作台的全部样式：外框（app.css）、正文编辑器（editor.css）、各个界面组件（components.css）。
 * VitePress 打包时会把所有组件的 <style> 合进一个公共样式文件，每个博客页面都要下载。
 * 这里改成用 ?inline 读成文字，打开写作台时才写进 <head>，博客的其他页面不受影响。
 * 所以写作台的组件里不要再写 <style>，样式加到这三个文件里；类名都以 wr- 开头。
 */
import appCss from './app.css?inline'
import editorCss from './editor.css?inline'
import componentsCss from './components.css?inline'

let installed = false

export function installWriterStyles() {
  if (installed || typeof document === 'undefined') return
  installed = true
  const style = document.createElement('style')
  style.setAttribute('data-writer-styles', '')
  style.textContent = [appCss, editorCss, componentsCss].join('\n')
  document.head.appendChild(style)
}
