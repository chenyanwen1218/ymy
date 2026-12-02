<script setup lang="ts">
/*
 * 背景连线动画（自己实现，不引入库）：缓慢漂移的点，两点离得近就连线，越近线越明显；
 * 鼠标附近的点会被吸过去，并和鼠标连线。颜色取 --blog-accent，跟着明暗模式变。
 * 窄屏（< 768px）和触屏设备上不显示；系统开了“减少动态效果”时只画一帧静止画面。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

interface Dot {
  x: number
  y: number
  vx: number
  vy: number
}

const MAX_DOTS = 56
/** 每多少平方像素放一个点 */
const AREA_PER_DOT = 26000
/** 两点连线的最大距离（像素） */
const LINK_DIST = 130
/** 鼠标的影响范围（像素） */
const MOUSE_DIST = 180
const DOT_RADIUS = 1.4
const DOT_ALPHA = 0.45
const LINE_ALPHA = 0.26
/** 深色模式下主题色更亮，整体再淡一点 */
const DARK_FACTOR = 0.75

const LINK2 = LINK_DIST * LINK_DIST
const MOUSE2 = MOUSE_DIST * MOUSE_DIST
const TAU = Math.PI * 2

const canvasRef = ref<HTMLCanvasElement | null>(null)

let ctx: CanvasRenderingContext2D | null = null
let dots: Dot[] = []
let width = 0
let height = 0
let color = ''
let alphaScale = 1
/** 连线的颜色（月白），点的颜色是上面的 color（主题色） */
let lineColor = ''
/** 当前是否显示（宽屏、非触屏） */
let shown = false
/** false：减少动态效果，只画静止画面 */
let animate = false
let raf = 0
let resizeRaf = 0
let last = 0
const mouse = { x: 0, y: 0, on: false }

let mqWide: MediaQueryList | null = null
let mqCoarse: MediaQueryList | null = null
let mqReduce: MediaQueryList | null = null
let observer: MutationObserver | null = null

/** 把计算后的颜色转成画布一定认识的写法：color-mix() 的结果会被写成 color(srgb r g b) */
function toCanvasColor(css: string) {
  const m = css.match(/color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)/i)
  if (!m) return css
  const [r, g, b] = m.slice(1, 4).map((v) => Math.round(Math.min(1, Math.max(0, Number(v))) * 255))
  return `rgb(${r}, ${g}, ${b})`
}

/** canvas 的 CSS color 设成了 var(--blog-accent)，读它的计算值就是当前主题色 */
function readColor() {
  const el = canvasRef.value
  if (!el) return
  const style = getComputedStyle(el)
  color = toCanvasColor(style.color)
  lineColor = toCanvasColor(style.outlineColor)
  alphaScale = document.documentElement.classList.contains('dark') ? DARK_FACTOR : 1
}

function createDot(): Dot {
  const angle = Math.random() * TAU
  // 每帧（按 60 帧算）移动的像素
  const speed = 0.12 + Math.random() * 0.28
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed
  }
}

function resize() {
  const el = canvasRef.value
  if (!el || !ctx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  width = el.clientWidth
  height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const target = Math.min(MAX_DOTS, Math.round((width * height) / AREA_PER_DOT))
  if (dots.length > target) dots.length = target
  while (dots.length < target) dots.push(createDot())
  for (const d of dots) {
    if (d.x > width) d.x = Math.random() * width
    if (d.y > height) d.y = Math.random() * height
  }
}

function step(dt: number) {
  for (const d of dots) {
    d.x += d.vx * dt
    d.y += d.vy * dt
    if (d.x < 0 || d.x > width) {
      d.vx = -d.vx
      d.x = Math.min(width, Math.max(0, d.x))
    }
    if (d.y < 0 || d.y > height) {
      d.vy = -d.vy
      d.y = Math.min(height, Math.max(0, d.y))
    }
    if (mouse.on) {
      const dx = d.x - mouse.x
      const dy = d.y - mouse.y
      const d2 = dx * dx + dy * dy
      // 在鼠标周围一圈里的点往鼠标靠，靠到半径一半左右停下，围成一圈
      if (d2 < MOUSE2 && d2 > MOUSE2 / 4) {
        const pull = Math.min(1, 0.03 * dt)
        d.x -= dx * pull
        d.y -= dy * pull
      }
    }
  }
}

function line(x1: number, y1: number, x2: number, y2: number, alpha: number) {
  if (!ctx) return
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = color
  ctx.strokeStyle = lineColor
  ctx.lineWidth = 1

  ctx.globalAlpha = DOT_ALPHA * alphaScale
  ctx.beginPath()
  for (const d of dots) {
    ctx.moveTo(d.x + DOT_RADIUS, d.y)
    ctx.arc(d.x, d.y, DOT_RADIUS, 0, TAU)
  }
  ctx.fill()

  const withMouse = animate && mouse.on
  for (let i = 0; i < dots.length; i++) {
    const a = dots[i]
    for (let j = i + 1; j < dots.length; j++) {
      const b = dots[j]
      const dx = a.x - b.x
      const dy = a.y - b.y
      const d2 = dx * dx + dy * dy
      if (d2 < LINK2) line(a.x, a.y, b.x, b.y, (1 - d2 / LINK2) * LINE_ALPHA * alphaScale)
    }
    if (withMouse) {
      const dx = a.x - mouse.x
      const dy = a.y - mouse.y
      const d2 = dx * dx + dy * dy
      if (d2 < MOUSE2) line(a.x, a.y, mouse.x, mouse.y, (1 - d2 / MOUSE2) * LINE_ALPHA * alphaScale)
    }
  }
  ctx.globalAlpha = 1
}

function frame(now: number) {
  raf = requestAnimationFrame(frame)
  // 按经过的时间移动，高刷新率屏幕上速度也一样；切回标签页时不跳一大步
  const dt = last ? Math.min(now - last, 64) / (1000 / 60) : 1
  last = now
  step(dt)
  draw()
}

function startLoop() {
  if (raf || !shown || !animate || document.hidden) return
  last = 0
  raf = requestAnimationFrame(frame)
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

/** 按屏幕宽度、指针类型、动态效果设置决定显示与否 */
function update() {
  const el = canvasRef.value
  if (!el) return
  stopLoop()
  shown = !!mqWide?.matches && !mqCoarse?.matches
  animate = !mqReduce?.matches
  if (!shown) {
    el.style.display = 'none'
    // 释放画布占用的内存
    el.width = 0
    el.height = 0
    dots = []
    return
  }
  el.style.display = ''
  ctx ??= el.getContext('2d')
  if (!ctx) return
  readColor()
  resize()
  draw()
  startLoop()
}

function onResize() {
  if (!shown || resizeRaf) return
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0
    resize()
    if (!raf) draw()
  })
}

function onMouseMove(e: MouseEvent) {
  mouse.x = e.clientX
  mouse.y = e.clientY
  mouse.on = true
}

function onMouseOut(e: MouseEvent) {
  // 移出窗口
  if (!e.relatedTarget) mouse.on = false
}

function onVisibility() {
  if (document.hidden) stopLoop()
  else startLoop()
}

onMounted(() => {
  mqWide = window.matchMedia('(min-width: 768px)')
  mqCoarse = window.matchMedia('(pointer: coarse)')
  mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  for (const mq of [mqWide, mqCoarse, mqReduce]) mq.addEventListener('change', update)

  window.addEventListener('resize', onResize, { passive: true })
  window.addEventListener('mousemove', onMouseMove, { passive: true })
  document.addEventListener('mouseout', onMouseOut, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)

  // 切换明暗模式时 <html> 的 class 会变，重新读取主题色
  observer = new MutationObserver(() => {
    if (!shown) return
    readColor()
    if (!raf) draw()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  update()
})

onBeforeUnmount(() => {
  stopLoop()
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
  resizeRaf = 0
  for (const mq of [mqWide, mqCoarse, mqReduce]) mq?.removeEventListener('change', update)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('mousemove', onMouseMove)
  document.removeEventListener('mouseout', onMouseOut)
  document.removeEventListener('visibilitychange', onVisibility)
  observer?.disconnect()
  observer = null
  const el = canvasRef.value
  if (el) {
    el.width = 0
    el.height = 0
  }
  ctx = null
  dots = []
  shown = false
})
</script>

<template>
  <canvas ref="canvasRef" class="blog-fx-nest" aria-hidden="true" />
</template>

<style scoped>
.blog-fx-nest {
  position: fixed;
  inset: 0;
  z-index: var(--blog-z-canvas);
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  /* 只用来读取主题色，画布本身不受影响 */
  color: var(--blog-accent);
  /* 只用来让脚本读出连线的颜色，画布没有描边 */
  outline: 0 solid var(--blog-text);
}
@media print {
  .blog-fx-nest {
    display: none;
  }
}
</style>
