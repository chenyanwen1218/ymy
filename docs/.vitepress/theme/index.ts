import DefaultTheme from 'vitepress/theme-without-fonts'
import type { Theme } from 'vitepress'
import Layout from './components/Layout.vue'

// 默认主题的样式先加载（Markdown 正文、代码块、提示块、搜索框），再用我们自己的覆盖
import './styles/vars.css'
import './styles/base.css'
import './styles/content.css'
import './styles/post.css'

export default {
  extends: DefaultTheme,
  Layout
} satisfies Theme
