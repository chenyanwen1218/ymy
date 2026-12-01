/* 共享的滚动状态：全站只挂一个 passive 监听，用 requestAnimationFrame 合并更新 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

const y = ref(0)
const direction = ref<'up' | 'down'>('up')
/** 阅读进度 0 ~ 100 */
const progress = ref(0)

let users = 0
let ticking = false
let lastY = 0

function update() {
  ticking = false
  const cur = window.scrollY
  if (cur !== lastY) direction.value = cur > lastY ? 'down' : 'up'
  lastY = cur
  y.value = cur
  const max = document.documentElement.scrollHeight - window.innerHeight
  progress.value = max > 0 ? Math.min(100, Math.max(0, Math.round((cur / max) * 100))) : 0
}

function onScroll() {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(update)
  }
}

export function useScrollState() {
  onMounted(() => {
    if (users++ === 0) {
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', onScroll, { passive: true })
    }
    update()
  })
  onBeforeUnmount(() => {
    if (--users === 0) {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  })
  return { y, direction, progress }
}
