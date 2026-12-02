/*
 * 樱花花瓣：用一个 canvas 画，首页横幅和全站背景共用这一份代码。
 *
 * - 花瓣有远近：近的大、飘得快、更清楚；远的小、慢、淡。
 * - 飘的时候会打转、会翻面（宽度随角度变窄再变宽）。
 * - 平时有一点往左的风；隔一会儿来一阵大风，一批花瓣斜着飘走，然后慢慢回落。
 * - 横幅模式下，鼠标划过会把附近的花瓣吹开（只在有鼠标的电脑上，触屏不响应）。
 * - 开了系统「减少动态效果」：只画一帧静止画面。
 * - 标签页切走、横幅滚出屏幕时暂停，不费电。
 *
 * 只在 canvas 上画，不改页面布局。颜色从 CSS 变量读（vars.css 的 --blog-petal*），这里不写死颜色。
 */

export type SakuraMode = 'banner' | 'ambient'

interface Petal {
  x: number
  y: number
  /** 远近：0.35 最远，1 最近 */
  z: number
  /** 花瓣长度（CSS 像素） */
  size: number
  fall: number
  angle: number
  spin: number
  spinBase: number
  flip: number
  flipSpeed: number
  sway: number
  swaySpeed: number
  swayAmp: number
  tint: number
  pushX: number
  pushY: number
}

/** 预先画好的花瓣贴图有多长（CSS 像素），每片花瓣画的时候按自己的大小缩放 */
const SPRITE_LEN = 28
const TAU = Math.PI * 2
/** 平时的风（往左，每帧多少像素） */
const BASE_WIND = -0.35
/** 鼠标影响的范围（CSS 像素） */
const MOUSE_R = 120
const MAX_PUSH = 9

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** 在 canvas 上开始画花瓣，返回停止并清理的函数 */
export function createSakura(canvas: HTMLCanvasElement, mode: SakuraMode): () => void {
  const context = canvas.getContext('2d')
  if (!context) return () => {}
  const ctx: CanvasRenderingContext2D = context
  const banner = mode === 'banner'

  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)')
  const mqFine = matchMedia('(hover: hover) and (pointer: fine)')
  const mqSmall = matchMedia('(max-width: 767px), (pointer: coarse)')

  let width = 0
  let height = 0
  let dpr = 0
  let alpha = 1
  let sprites: HTMLCanvasElement[] = []
  const petals: Petal[] = []

  let raf = 0
  let last = 0
  let onScreen = true

  let wind = BASE_WIND
  let windTarget = BASE_WIND
  let gustIn = rand(180, 420)
  let gustLeft = 0

  const mouse = { x: 0, y: 0, vx: 0, vy: 0, t: 0, on: false }

  /* ---------- 贴图 ---------- */
  function makeSprite(base: string, tip: string) {
    const len = Math.ceil(SPRITE_LEN * dpr)
    const w = Math.ceil(len * 0.8)
    const c = document.createElement('canvas')
    c.width = w
    c.height = len
    const g = c.getContext('2d')
    if (!g) return c
    const L = len
    const W = w * 0.92
    g.translate(w / 2, L / 2)
    // 樱花花瓣：下面窄，连着花萼；上面宽，顶端有一个小缺口
    g.beginPath()
    g.moveTo(0, L * 0.48)
    g.bezierCurveTo(W * 0.62, L * 0.28, W * 0.58, -L * 0.34, W * 0.2, -L * 0.48)
    g.lineTo(0, -L * 0.33)
    g.lineTo(-W * 0.2, -L * 0.48)
    g.bezierCurveTo(-W * 0.58, -L * 0.34, -W * 0.62, L * 0.28, 0, L * 0.48)
    g.closePath()
    const grad = g.createLinearGradient(0, L * 0.48, 0, -L * 0.48)
    grad.addColorStop(0, base)
    grad.addColorStop(1, tip)
    g.fillStyle = grad
    g.fill()
    return c
  }

  function readColors() {
    const style = getComputedStyle(canvas)
    const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
    const base = get(banner ? '--blog-petal-on-image' : '--blog-petal', 'pink')
    const tip = get(banner ? '--blog-petal-on-image-light' : '--blog-petal-light', base)
    alpha = clamp(Number(get(banner ? '--blog-petal-on-image-alpha' : '--blog-petal-alpha', '1')) || 1, 0, 1)
    sprites = [makeSprite(base, tip), makeSprite(tip, tip), makeSprite(base, base)]
  }

  /* ---------- 花瓣 ---------- */
  function place(p: Petal, anywhere: boolean) {
    const m = p.size * 2
    p.pushX = 0
    p.pushY = 0
    if (anywhere) {
      p.x = rand(-m, width + m)
      p.y = rand(-m, height)
    } else if (Math.random() < 0.65) {
      // 从上边进来，偏右一些（风往左吹）
      p.x = rand(width * 0.05, width * 1.25)
      p.y = -m
    } else {
      // 从右边进来
      p.x = width + m
      p.y = rand(-m, height * 0.7)
    }
  }

  function createPetal(): Petal {
    const z = rand(0.35, 1)
    const spin = rand(-0.02, 0.02)
    const p: Petal = {
      x: 0,
      y: 0,
      z,
      size: rand(9, 13) * (0.55 + z * 0.75),
      fall: rand(0.45, 0.8),
      angle: rand(0, TAU),
      spin,
      spinBase: spin,
      flip: rand(0, TAU),
      flipSpeed: rand(0.02, 0.05),
      sway: rand(0, TAU),
      swaySpeed: rand(0.01, 0.025),
      swayAmp: rand(0.2, 0.6),
      tint: Math.floor(Math.random() * 3),
      pushX: 0,
      pushY: 0
    }
    place(p, true)
    return p
  }

  /**
   * 屏幕越大花瓣越多；手机上少一些；背景模式在手机上不画。
   * 想调多少：改下面的数字。前一个数越小花瓣越密，后两个是最少和最多几片。
   */
  function targetCount() {
    const area = width * height
    if (banner) {
      return mqSmall.matches ? clamp(Math.round(area / 10000), 18, 44) : clamp(Math.round(area / 8000), 36, 120)
    }
    return mqSmall.matches ? 0 : clamp(Math.round(area / 45000), 10, 28)
  }

  /* ---------- 每一帧 ---------- */
  function step(dt: number) {
    // 风：等一会儿 → 来一阵大风 → 吹一会儿 → 回落
    if (gustLeft > 0) {
      gustLeft -= dt
      if (gustLeft <= 0) {
        windTarget = BASE_WIND
        gustIn = rand(360, 720)
      }
    } else {
      gustIn -= dt
      if (gustIn <= 0) {
        gustLeft = rand(90, 170)
        windTarget = rand(-2.6, -1.6)
      }
    }
    wind += (windTarget - wind) * Math.min(1, 0.025 * dt)
    const gust = clamp((wind - BASE_WIND) / -2, 0, 1)

    const decay = Math.pow(0.93, dt)
    mouse.vx *= Math.pow(0.8, dt)
    mouse.vy *= Math.pow(0.8, dt)
    const speed = Math.hypot(mouse.vx, mouse.vy)
    const R2 = MOUSE_R * MOUSE_R

    for (const p of petals) {
      p.sway += p.swaySpeed * dt
      p.x += (wind * (0.45 + p.z * 0.75) + Math.sin(p.sway) * p.swayAmp + p.pushX) * dt
      p.y += (p.fall * (0.55 + p.z * 0.75) + Math.cos(p.sway * 0.8) * 0.18 + p.pushY) * dt
      p.spin += (p.spinBase - p.spin) * Math.min(1, 0.02 * dt)
      p.angle += p.spin * dt
      p.flip += p.flipSpeed * (1 + gust * 1.5) * dt
      p.pushX *= decay
      p.pushY *= decay

      // 鼠标：越近、鼠标动得越快，吹得越远
      if (mouse.on) {
        const dx = p.x - mouse.x
        const dy = p.y - mouse.y
        const d2 = dx * dx + dy * dy
        if (d2 < R2 && d2 > 0.01) {
          const d = Math.sqrt(d2)
          const near = 1 - d / MOUSE_R
          const f = near * (0.12 + Math.min(speed, 24) * 0.05) * dt
          p.pushX = clamp(p.pushX + (dx / d) * f + mouse.vx * 0.03 * near, -MAX_PUSH, MAX_PUSH)
          p.pushY = clamp(p.pushY + (dy / d) * f + mouse.vy * 0.03 * near, -MAX_PUSH, MAX_PUSH)
          p.spin += (Math.random() - 0.5) * 0.02 * near * dt
        }
      }

      const m = p.size * 2
      if (p.y > height + m || p.y < -m * 6 || p.x < -m * 2 || p.x > width + m * 4) place(p, false)
    }
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!sprites.length) return
    for (const p of petals) {
      const img = sprites[p.tint]
      const k = p.size / SPRITE_LEN
      // 翻面：宽度跟着角度变，最窄时还留一点
      const sx = 0.18 + 0.82 * Math.abs(Math.cos(p.flip))
      const c = Math.cos(p.angle)
      const s = Math.sin(p.angle)
      ctx.globalAlpha = alpha * (banner ? 0.5 + p.z * 0.5 : 0.35 + p.z * 0.65)
      ctx.setTransform(c * sx * k, s * sx * k, -s * k, c * k, p.x * dpr, p.y * dpr)
      ctx.drawImage(img, -img.width / 2, -img.height / 2)
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    // 按经过的时间算，高刷新率屏幕上速度一样；切回来时不会一下跳很远
    const dt = last ? Math.min(now - last, 64) / (1000 / 60) : 1
    last = now
    step(dt)
    draw()
  }

  /** 该动的时候动，不该动的时候停下，并画一帧静止画面 */
  function sync() {
    const run = !mqReduce.matches && onScreen && !document.hidden && petals.length > 0
    if (run && !raf) {
      last = 0
      raf = requestAnimationFrame(frame)
    } else if (!run) {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      draw()
    }
  }

  /* ---------- 尺寸 ---------- */
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) {
      width = height = 0
      petals.length = 0
      sync()
      return
    }
    const nextDpr = Math.min(2, window.devicePixelRatio || 1)
    const dprChanged = nextDpr !== dpr
    width = w
    height = h
    dpr = nextDpr
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    if (dprChanged || !sprites.length) readColors()

    const n = targetCount()
    while (petals.length > n) petals.splice(Math.floor(Math.random() * petals.length), 1)
    while (petals.length < n) petals.push(createPetal())
    // 远的先画，近的盖在上面
    petals.sort((a, b) => a.z - b.z)
    draw()
    sync()
  }

  /* ---------- 鼠标（只在横幅上，只认鼠标和触控笔） ---------- */
  function onPointerMove(e: PointerEvent) {
    if (!mqFine.matches || e.pointerType === 'touch') return
    const r = canvas.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const inside = x >= 0 && y >= 0 && x <= r.width && y <= r.height
    const now = performance.now()
    if (inside && mouse.on) {
      const frames = Math.max(1, (now - mouse.t) / (1000 / 60))
      mouse.vx = mouse.vx * 0.5 + ((x - mouse.x) / frames) * 0.5
      mouse.vy = mouse.vy * 0.5 + ((y - mouse.y) / frames) * 0.5
    } else {
      mouse.vx = 0
      mouse.vy = 0
    }
    mouse.x = x
    mouse.y = y
    mouse.t = now
    mouse.on = inside
  }
  function onPointerLeave() {
    mouse.on = false
  }

  /* ---------- 监听 ---------- */
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)

  let intersection: IntersectionObserver | null = null
  if (banner) {
    intersection = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      if (!onScreen) mouse.on = false
      sync()
    })
    intersection.observe(canvas)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('blur', onPointerLeave)
  }

  // 切换浅色 / 深色时重新读颜色（背景模式的花瓣颜色跟着变）
  const themeObserver = new MutationObserver(() => {
    readColors()
    if (!raf) draw()
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  const onSmallChange = () => resize()
  mqReduce.addEventListener('change', sync)
  mqSmall.addEventListener('change', onSmallChange)
  document.addEventListener('visibilitychange', sync)

  return () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    resizeObserver.disconnect()
    intersection?.disconnect()
    themeObserver.disconnect()
    window.removeEventListener('pointermove', onPointerMove)
    document.documentElement.removeEventListener('pointerleave', onPointerLeave)
    window.removeEventListener('blur', onPointerLeave)
    mqReduce.removeEventListener('change', sync)
    mqSmall.removeEventListener('change', onSmallChange)
    document.removeEventListener('visibilitychange', sync)
  }
}
