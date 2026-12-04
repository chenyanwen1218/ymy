/*
 * 看板娘的舞台：下载 Live2D Cubism Core 和渲染代码，把模型画到 canvas 上。
 *
 * 渲染用的是 live2d-widgets 打包好的 Cubism SDK for Web（里面的 AppDelegate），文件原样放在 docs/public/live2d/widget/。
 * live2d-widgets 自带的提示框、工具栏和它在页面上加的鼠标监听都不用：
 * 它们没法移除（切换页面会越积越多），转头的方向在页面滚动后也会算错。鼠标跟随、点击范围、暂停、销毁都在这里自己做。
 *
 * 镜头：只拍头顶到大腿（脚在屏幕外面），人物居中。每秒最多画 30 帧；页面切到后台、看板娘暂时不显示时不画。
 * still（减少动态效果）：不做动作、不呼吸摇晃、不跟着鼠标转头，画到睁着眼的一帧就停住。
 */
import { withBase } from 'vitepress'

const CORE_URL = '/live2d/core/live2dcubismcore.min.js'
const RENDERER_URL = '/live2d/widget/chunk/index2.js'
const MODEL_URL = '/live2d/hiyori/Hiyori.model3.json'

const FRAME_MS = 1000 / 30
/** 模型、动作、贴图都加载完的状态（示例代码 LAppModel 里的 LoadStep.CompleteSetup） */
const READY_STATE = 22
/** 下载 Core、渲染代码和模型文件最多等这么久（网慢时 1 MB 多要下载一会儿） */
const DOWNLOAD_TIMEOUT = 60000
/** 下载完以后，模型在页面前台时最多这么久还没画出来就放弃 */
const LOAD_TIMEOUT = 20000
const IDLE_GROUP = 'Idle'
/** 点身体时播的动作组和优先级（示例代码里的 PriorityNormal） */
const TAP_GROUP = 'TapBody'
const TAP_PRIORITY = 2
/** 头顶离画布顶边多远（占画布高度的比例）。对话框的位置按它摆，改了要同时改 Live2dCharacter.vue 里的 --l2d-head */
export const HEAD_GAP = 0.06
/** 画布底边切在身高的哪里：0.62 大约是大腿中间 */
const SHOW = 0.62
/** 头的中心大约在身高的这个位置（从头顶往下算），用来算往哪边看 */
const FACE_AT = 0.075
/** still 时先画这么久，让头发、头的朝向稳定下来再停住（第一次出现前、中途改成 still 时） */
const SETTLE_MS = 1500
const RESETTLE_MS = 1000

/* ---------- 用到的 Cubism SDK 示例代码里的对象（它们没有类型声明，只写用到的部分） ---------- */
interface CubismModel {
  getDrawableCount(): number
  getDrawableOpacity(index: number): number
  getDrawableIndex(id: unknown): number
  getDrawableVertexCount(index: number): number
  getDrawableVertices(index: number): Float32Array
  getParameterValueById(id: unknown): number
}
interface ModelMatrix {
  transformX(x: number): number
  transformY(y: number): number
  /** 都是直接设成这个值，不是在原来的基础上叠加 */
  scale(x: number, y: number): void
  translate(x: number, y: number): void
}
interface AppModel {
  _state: number
  _breath: unknown
  getRenderer(): { saveProfile(): void; restoreProfile(): void } | null
  _motionManager: { stopAllMotions(): void }
  _modelSetting: {
    getHitAreasCount(): number
    getHitAreaId(index: number): unknown
    getEyeBlinkParameterCount(): number
    getEyeBlinkParameterId(index: number): unknown
  } | null
  getModel(): CubismModel | null
  getModelMatrix(): ModelMatrix | null
  setDragging(x: number, y: number): void
  startRandomMotion(group: string, priority: number): unknown
  release(): void
}
interface Live2DManager {
  _models: { at(index: number): AppModel | undefined }
  releaseAllModel(): void
}
interface Subdelegate {
  getLive2DManager(): Live2DManager | null
  _resizeObserver?: ResizeObserver | null
  _textureManager?: { release(): void } | null
}
interface AppDelegate {
  initialize(): boolean
  changeModel(path: string): void
  run(): void
  stop(): void
  releaseEventListener(): void
  readonly subdelegates: { at(index: number): Subdelegate | undefined; clear(): void }
}
interface RendererModule {
  AppDelegate: new () => AppDelegate
}
declare global {
  interface Window {
    Live2DCubismCore?: { Version?: { csmGetVersion(): number } }
  }
}

/** 可以点的范围（头和身体），单位是 CSS 像素，相对于 canvas 左上角 */
export interface HitBox {
  left: number
  top: number
  width: number
  height: number
}

export interface StageOptions {
  still: boolean
  /** 点击范围算出来、或者画布大小变了时调用 */
  onHitBox?: (box: HitBox) => void
}

export interface Stage {
  /** 模型第一次画出来时完成；加载失败、超时时出错 */
  ready: Promise<void>
  /** 播一个点身体的动作（still 时不播） */
  tap(): void
  setStill(still: boolean): void
  /** false 暂停（不画），true 继续 */
  setActive(active: boolean): void
  /** 停下、移除监听、释放显存。可以重复调用 */
  dispose(): void
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const clamp = (v: number, min = -1, max = 1) => Math.min(max, Math.max(min, v))

/* ---------- Core 和渲染代码只下载一次，看板娘收起再召唤时直接用 ---------- */
let coreLoading: Promise<void> | null = null
let rendererLoading: Promise<RendererModule> | null = null

function loadCore() {
  coreLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = withBase(CORE_URL)
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      coreLoading = null
      reject(new Error('Cubism Core 下载失败'))
    }
    document.head.appendChild(script)
  }).then(waitCoreReady)
  return coreLoading
}

/** Core 里的 WebAssembly 是异步初始化的，能读到版本号才算准备好 */
async function waitCoreReady() {
  for (let i = 0; i < 250; i++) {
    try {
      if (window.Live2DCubismCore?.Version?.csmGetVersion()) return
    } catch {
      /* 还没初始化好 */
    }
    await sleep(20)
  }
  coreLoading = null
  throw new Error('Cubism Core 初始化超时')
}

function loadRenderer() {
  rendererLoading ??= (import(/* @vite-ignore */ withBase(RENDERER_URL)) as Promise<RendererModule>).then(
    (mod) => {
      // 渲染代码引入的 waifu-tips.js 会顺手定义 live2d-widgets 自己的入口 window.initWidget，这里用不到，删掉
      Reflect.deleteProperty(window, 'initWidget')
      return mod
    },
    (err) => {
      rendererLoading = null
      throw err
    }
  )
  return rendererLoading
}

/**
 * 先把模型的所有文件下载到内存里，再交给渲染代码，渲染代码要文件时直接从内存给它（见 serveFromMemory）。
 * 渲染代码自己下载时，断网、连接中断这类错误没有处理，会在控制台报“未处理的错误”，模型也会一直卡在半路；
 * 同一个文件同时下载两遍时，浏览器有时还会让其中一个一直读不完。
 * 贴图（Hiyori.1024/）渲染代码用 <img> 加载，不经过这里，下载一遍只是为了放进浏览器缓存。
 * 返回：地址 → 文件内容
 */
async function prefetchModel() {
  const modelUrl = new URL(withBase(MODEL_URL), location.href).href
  const dir = modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1)
  const res = await fetch(modelUrl)
  if (!res.ok) throw new Error(`模型设置下载失败（${res.status}）`)
  const settingBytes = await res.arrayBuffer()
  const setting = JSON.parse(new TextDecoder().decode(settingBytes)) as {
    FileReferences?: {
      Moc?: string
      Textures?: string[]
      Physics?: string
      Pose?: string
      Motions?: Record<string, { File: string }[]>
    }
  }
  const refs = setting.FileReferences ?? {}
  const files = [
    refs.Moc,
    refs.Physics,
    refs.Pose,
    ...(refs.Textures ?? []),
    ...Object.values(refs.Motions ?? {}).flatMap((group) => group.map((m) => m.File))
  ].filter((f): f is string => !!f)
  const store = new Map<string, ArrayBuffer>([[modelUrl, settingBytes]])
  await Promise.all(
    files.map(async (file) => {
      const url = new URL(file, dir).href
      const r = await fetch(url)
      if (!r.ok) throw new Error(`模型文件下载失败（${r.status}）：${file}`)
      store.set(url, await r.arrayBuffer())
    })
  )
  return store
}

/**
 * 渲染代码加载模型期间，它请求模型文件夹里的文件时，直接用内存里下载好的内容回应，不再走网络。
 * 只拦截 store 里有的地址，别的请求照常。返回一个函数，调用它恢复原来的 fetch。
 */
function serveFromMemory(store: Map<string, ArrayBuffer>) {
  const original = window.fetch
  const patched: typeof window.fetch = (input, init) => {
    const url = typeof input === 'string' || input instanceof URL ? new URL(input, location.href).href : input.url
    const bytes = store.get(url)
    if (!bytes || (init?.method && init.method !== 'GET')) return original(input, init)
    // 每次给一份新的拷贝：渲染代码有的会把内容交给 WebAssembly，不能共用
    return Promise.resolve(new Response(bytes.slice(0), { status: 200 }))
  }
  window.fetch = patched
  return () => {
    // 期间别的代码也改了 fetch 的话，就不动它
    if (window.fetch === patched) window.fetch = original
  }
}

/** 一组网格顶点的外框 */
function bounds(cm: CubismModel, indexes: Iterable<number>) {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const index of indexes) {
    const n = cm.getDrawableVertexCount(index)
    const v = cm.getDrawableVertices(index)
    for (let i = 0; i < n; i++) {
      const x = v[i * 2]
      const y = v[i * 2 + 1]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  return Number.isFinite(minX) ? { minX, maxX, minY, maxY } : null
}

/**
 * 在 canvas 上加载模型。canvas 的 id 必须是 live2d（渲染代码按 id 找它），创建时要已经在页面上、有大小。
 * 画布要是正方形或者宽比高大：高比宽大时，示例代码每一帧都会重设模型的大小，镜头就不起作用了。
 */
export async function createStage(canvas: HTMLCanvasElement, options: StageOptions): Promise<Stage> {
  // 浏览器不支持 WebGL 2 就不用下载了
  if (typeof WebGL2RenderingContext === 'undefined') throw new Error('浏览器不支持 WebGL 2')

  // 网络卡住时请求可能一直不结束，最多等 DOWNLOAD_TIMEOUT
  let timer = 0
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`下载超时（${DOWNLOAD_TIMEOUT / 1000} 秒）`)), DOWNLOAD_TIMEOUT)
  })
  const [, { AppDelegate }, files] = await Promise.race([
    Promise.all([loadCore(), loadRenderer(), prefetchModel()]),
    timeout
  ]).finally(() => window.clearTimeout(timer))
  if (!canvas.isConnected) throw new Error('已经取消')

  // 先自己拿 WebGL 2：拿不到就不显示。渲染代码之后再拿，拿到的是同一个，参数以第一次为准：
  // 不保留上一帧（每帧都重画，保留反而慢）；笔记本上优先用省电的显卡
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power'
  })
  if (!gl) throw new Error('浏览器不支持 WebGL 2')

  const delegate = new AppDelegate()
  delegate.initialize()
  // 不用它在 document 上加的鼠标监听，换成下面自己写的
  delegate.releaseEventListener()
  // 模型加载完（或者取消）以前，渲染代码要的模型文件都从内存给
  let stopServing: (() => void) | null = serveFromMemory(files)
  const doneServing = () => {
    stopServing?.()
    stopServing = null
  }
  delegate.changeModel(withBase(MODEL_URL))

  const subdelegate = () => delegate.subdelegates.at(0)
  const model = () => subdelegate()?.getLive2DManager()?._models.at(0)

  let still = options.still
  let active = true
  let ready = false
  let settled = false
  let settleUntil = 0
  let disposed = false
  let raf = 0
  let last = 0
  let visibleTime = 0
  let lastFrame = 0
  /** 脸在画布里的位置（比例），镜头定好以后算出来 */
  let faceX = 0.5
  let faceY = HEAD_GAP + 0.1
  /** still 时先拿掉呼吸，恢复时放回去 */
  let breath: unknown = null

  // 鼠标位置：移动时只记下来，画的时候再换算成转头的方向
  let pointerX = NaN
  let pointerY = NaN

  let resolveReady!: () => void
  let rejectReady!: (err: Error) => void
  const ready$ = new Promise<void>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  // 没人等它出错时也不要报“未处理的错误”
  ready$.catch(() => {})

  /** 画一帧：run() 会顺手预约下一帧，马上用 stop() 取消，帧率由这里自己控制 */
  function draw() {
    delegate.run()
    delegate.stop()
  }

  /**
   * 渲染器每画一帧，都会先用 gl.getParameter 读出 20 来项 WebGL 状态、画完再恢复，好和别的代码共用同一个画布。
   * 每次读都要等显卡把上一帧画完，很慢（软件渲染时一次要 7 毫秒，几乎占满主线程）。
   * 这个画布只有看板娘在用，每帧需要的状态渲染器自己会设好（preDraw、setRenderState），所以不用存也不用恢复。
   */
  function skipStateSaving() {
    const renderer = model()?.getRenderer()
    if (!renderer) return
    renderer.saveProfile = () => {}
    renderer.restoreProfile = () => {}
  }

  /** 镜头：按模型的实际大小缩放、平移，让头顶离画布顶边 HEAD_GAP，画布底边切在身高的 SHOW 处 */
  function fitModel() {
    const m = model()
    const cm = m?.getModel()
    const matrix = m?.getModelMatrix()
    if (!cm || !matrix) return
    const visible: number[] = []
    for (let i = 0, n = cm.getDrawableCount(); i < n; i++) if (cm.getDrawableOpacity(i) > 0.01) visible.push(i)
    const b = bounds(cm, visible)
    if (!b || b.maxY <= b.minY) return
    const height = b.maxY - b.minY
    // 画布纵向是 -1（下）~ 1（上）
    const s = (2 - 2 * HEAD_GAP) / (SHOW * height)
    matrix.scale(s, s)
    matrix.translate((-s * (b.minX + b.maxX)) / 2, 1 - 2 * HEAD_GAP - s * b.maxY)
    faceX = 0.5
    faceY = HEAD_GAP + (s * FACE_AT * height) / 2
  }

  /** 点击范围：横向是身体那块网格（模型里的 HitArea）的宽度，纵向从头顶到它的下沿 */
  function updateHitBox() {
    const m = model()
    const cm = m?.getModel()
    const setting = m?._modelSetting
    const matrix = m?.getModelMatrix()
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!cm || !setting || !matrix || !w || !h || !setting.getHitAreasCount()) return
    const index = cm.getDrawableIndex(setting.getHitAreaId(0))
    const b = index < 0 ? null : bounds(cm, [index])
    if (!b) return
    // 画布宽 ≥ 高时，横向是 -宽高比 ~ 宽高比
    const ratio = w / h
    const px = (x: number) => clamp(((matrix.transformX(x) / ratio + 1) / 2) * w, 0, w)
    const py = (y: number) => clamp(((1 - matrix.transformY(y)) / 2) * h, 0, h)
    const left = px(b.minX)
    const top = Math.max(0, HEAD_GAP * h - 4)
    const box = { left, top, width: px(b.maxX) - left, height: py(b.minY) - top }
    if (box.width > 0 && box.height > 0) options.onHitBox?.(box)
  }

  /** still：不播待机动作、不呼吸；取消 still 时恢复 */
  function applyStill() {
    const m = model()
    // 已经释放的模型 _motionManager 是 null
    if (!m || !ready || disposed || !m._motionManager) return
    if (still) {
      if (!Object.prototype.hasOwnProperty.call(m, 'startRandomMotion')) {
        const original = Object.getPrototypeOf(m).startRandomMotion as AppModel['startRandomMotion']
        m.startRandomMotion = (group, priority) => (group === IDLE_GROUP ? -1 : original.call(m, group, priority))
      }
      m._motionManager.stopAllMotions()
      if (m._breath) {
        breath = m._breath
        m._breath = null
      }
    } else {
      Reflect.deleteProperty(m, 'startRandomMotion')
      if (breath && !m._breath) m._breath = breath
      breath = null
    }
  }

  /** 眨眼眨到一半时不要停住 */
  function eyesOpen() {
    const m = model()
    const cm = m?.getModel()
    const setting = m?._modelSetting
    if (!cm || !setting || !setting.getEyeBlinkParameterCount()) return true
    return cm.getParameterValueById(setting.getEyeBlinkParameterId(0)) > 0.9
  }

  /** 画布在屏幕上的位置：它是 fixed 的，只有窗口大小变了才会变，不用每帧都量 */
  let canvasRect: DOMRect | null = null
  function lookAt() {
    const m = model()
    if (!m || !ready) return
    if (still || Number.isNaN(pointerX)) {
      m.setDragging(0, 0)
      return
    }
    const r = (canvasRect ??= canvas.getBoundingClientRect())
    const x = r.left + r.width * faceX
    const y = r.top + r.height * faceY
    // 鼠标在屏幕最左（右）边时头转到最左（右），在屏幕顶上时抬头
    m.setDragging(clamp((pointerX - x) / (innerWidth / 2)), clamp((y - pointerY) / (innerHeight / 2)))
  }

  function frame(now: number) {
    raf = 0
    if (disposed || !active || document.hidden) return
    raf = requestAnimationFrame(frame)
    if (now - last < FRAME_MS - 1) return
    // 只算页面在前台的时间，后台加载完再切回来不算超时
    if (lastFrame) visibleTime += Math.min(now - lastFrame, 250)
    lastFrame = now
    last = now

    lookAt()
    draw()

    if (!ready) {
      if (model()?._state === READY_STATE) {
        ready = true
        doneServing()
        skipStateSaving()
        fitModel()
        applyStill()
        // 镜头变了，马上按新的镜头再画一帧
        draw()
        updateHitBox()
        settleUntil = now + SETTLE_MS
        // still 时等姿势、头发稳定下来再算准备好，免得一出现就看到头发在晃
        if (!still) resolveReady()
      } else if (visibleTime > LOAD_TIMEOUT) {
        doneServing()
        rejectReady(new Error(`模型加载超时（${LOAD_TIMEOUT / 1000} 秒）`))
        sleepLoop()
      }
      return
    }
    if (still && now >= settleUntil && eyesOpen()) {
      settled = true
      sleepLoop()
    }
    // 不是 still，或者已经停住了
    if (!still || settled) resolveReady()
  }

  function wake() {
    if (raf || disposed || !active || document.hidden || (still && settled)) return
    lastFrame = 0
    raf = requestAnimationFrame(frame)
  }
  function sleepLoop() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    pointerX = e.clientX
    pointerY = e.clientY
  }
  /** 鼠标移出窗口：回到正前方 */
  function onMouseOut(e: MouseEvent) {
    if (!e.relatedTarget) pointerX = pointerY = NaN
  }
  function onVisibility() {
    if (document.hidden) sleepLoop()
    else wake()
  }
  /** 窗口大小变了（画布的大小可能没变，位置变了） */
  function onWindowResize() {
    canvasRect = null
  }
  // 画布大小变了（换了屏幕宽度）：渲染代码自己会调整画布，这里重新算点击范围；停住的时候要补画几帧
  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return
    canvasRect = null
    requestAnimationFrame(() => {
      if (disposed) return
      updateHitBox()
      if (still && settled) {
        settled = false
        settleUntil = performance.now() + 100
        wake()
      }
    })
  })
  resizeObserver.observe(canvas)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('resize', onWindowResize, { passive: true })
  document.addEventListener('mouseout', onMouseOut, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)

  wake()

  /**
   * 模型还在加载时不能马上释放（加载完的回调还会用到它）。文件都在内存里，加载只要零点几秒，
   * 等它加载完再释放；最多等 5 秒（加载出错卡住了），到时候直接释放。
   */
  function release(waited = 0) {
    const m = model()
    if (m && m._state !== READY_STATE && waited < 5000) {
      setTimeout(() => release(waited + 250), 250)
      return
    }
    try {
      const sd = subdelegate()
      sd?._resizeObserver?.disconnect()
      m?.release()
      sd?.getLive2DManager()?.releaseAllModel()
      sd?._textureManager?.release()
      delegate.subdelegates.clear()
    } catch {
      /* 已经释放过 */
    }
    gl!.getExtension('WEBGL_lose_context')?.loseContext()
  }

  return {
    ready: ready$,
    tap() {
      if (ready && !still) model()?.startRandomMotion(TAP_GROUP, TAP_PRIORITY)
    },
    setStill(value) {
      if (value === still) return
      still = value
      settled = false
      applyStill()
      // 改成不动时，先画一会儿让头转回正前方再停
      settleUntil = performance.now() + RESETTLE_MS
      wake()
    },
    setActive(value) {
      active = value
      if (value) wake()
      else sleepLoop()
    },
    dispose() {
      if (disposed) return
      disposed = true
      doneServing()
      sleepLoop()
      rejectReady(new Error('已经取消'))
      resizeObserver.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('resize', onWindowResize)
      document.removeEventListener('mouseout', onMouseOut)
      document.removeEventListener('visibilitychange', onVisibility)
      release()
    }
  }
}
