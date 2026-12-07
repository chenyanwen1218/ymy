/*
 * 博主工具的样式：读成文字（?inline），第一次用到时写进 <head>，访客的页面不带这些样式。
 * 按钮、弹窗、表单、提示条沿用相册博主工具的样式（ao- 开头），笔记本自己的放在 owner.css（nb- 开头）。
 */
import css from './owner.css?inline'
import { installOwnerStyles as installAlbumOwnerStyles } from '../../album/owner/styles'

let installed = false

export function installOwnerStyles() {
  installAlbumOwnerStyles()
  if (installed || typeof document === 'undefined') return
  installed = true
  const style = document.createElement('style')
  style.setAttribute('data-notebook-owner', '')
  style.textContent = css
  document.head.appendChild(style)
}
