import DefaultTheme from 'vitepress/theme-without-fonts'
import type { Theme } from 'vitepress'
import Layout from './components/Layout.vue'

// 标题用的霞鹜文楷（屏幕阅读版，简体国标字形）。字体按字拆成小块，浏览器只下载页面上用到的字
import 'lxgw-wenkai-screen-webfont/lxgwwenkaigbscreen.css'

// 默认主题的样式先加载（Markdown 正文、代码块、提示块、搜索框），再用我们自己的覆盖
import './styles/vars.css'
import './styles/base.css'
import './styles/content.css'
import './styles/post.css'

export default {
  extends: DefaultTheme,
  Layout
} satisfies Theme
