/* 明暗切换：支持 View Transitions 的浏览器里，新配色从按钮位置圆形展开 */
import { nextTick } from 'vue'
import { useData } from 'vitepress'

export function useThemeToggle() {
  const { isDark } = useData()

  async function toggle(event?: MouseEvent) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!('startViewTransition' in document) || reduce) {
      isDark.value = !isDark.value
      return
    }
    const target = event?.currentTarget as HTMLElement | undefined
    const rect = target?.getBoundingClientRect()
    const x = rect ? rect.left + rect.width / 2 : innerWidth / 2
    const y = rect ? rect.top + rect.height / 2 : innerHeight / 2
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]

    await (document as Document & { startViewTransition: (cb: () => Promise<void>) => { ready: Promise<void> } })
      .startViewTransition(async () => {
        isDark.value = !isDark.value
        await nextTick()
      }).ready

    document.documentElement.animate(
      { clipPath: isDark.value ? clipPath.reverse() : clipPath },
      {
        duration: 420,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        pseudoElement: `::view-transition-${isDark.value ? 'old' : 'new'}(root)`
      }
    )
  }

  return { isDark, toggle }
}
