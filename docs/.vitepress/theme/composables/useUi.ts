/* 跨组件共享的界面状态 */
import { ref } from 'vue'

/** 搜索框是否打开（导航栏按钮、快捷键都改它，SearchHost 负责显示） */
export const searchOpen = ref(false)
/** 手机端侧边菜单 */
export const menuOpen = ref(false)
/** 手机端文章目录浮层（右下角“目录”按钮切换，TocCard 负责显示） */
export const tocOpen = ref(false)
/** 阅读模式：隐藏侧栏和页脚 */
export const readMode = ref(false)
/**
 * 手写编辑器开着（铺满屏幕）。开着的时候网站暂停背景视频、花瓣和看板娘，
 * 把手机、平板的算力留给写字，笔跟手一些。手写编辑器打开时设为 true，关掉时设回 false
 */
export const inkEditing = ref(false)

export function openSearch() {
  searchOpen.value = true
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
