/* 博主工具的样式：读成文字（?inline），第一次用到时写进 <head>，访客的页面不带这些样式 */
import css from './owner.css?inline'

let installed = false

export function installOwnerStyles() {
  if (installed || typeof document === 'undefined') return
  installed = true
  const style = document.createElement('style')
  style.setAttribute('data-album-owner', '')
  style.textContent = css
  document.head.appendChild(style)
}
