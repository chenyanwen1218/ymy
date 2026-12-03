<script setup lang="ts">
/*
 * 网页写作台的根组件：登录、建后端、按地址栏的 hash 切换页面（文章列表 / 新建 / 编辑）。
 * 只在打开 /write 时下载，不在服务端渲染。颜色变量（--wr-*）定义在根元素 .wr-app 上，编辑器组件也用这些变量。
 *
 * 登录方式：
 * - GitHub 访问令牌：verify() 通过后存进 localStorage（TOKEN_STORAGE_KEY），下次打开自动登录
 * - 本地测试仓库（只在 localhost）：createMockBackend，用博客现有的文章当初始内容；这个标签页里刷新还是本地模式
 * - 界面测试用的假后端（只在 localhost，地址带 ?fake=1，并且页面上有 window.__WRITER_FAKE_BACKEND__）
 */
import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch
} from 'vue'
import { useData } from 'vitepress'
import { CircleAlert, LoaderCircle } from 'lucide-vue-next'
import type { ThemeConfig } from '../types'
import type { WriterBackend, WriterTarget } from './types'
import { TOKEN_STORAGE_KEY, isLocalHost, useWriterTarget } from './config'
import { createGitHubBackend } from './lib/github'
import { deleteDraft, deleteImages, listDrafts } from './lib/drafts'
import { provideSession, type WriterSession } from './composables/useSession'
import { replace, useHashRouter } from './composables/useHashRoute'
import { resetPostIndex } from './composables/usePostIndex'
import { stopDeployWatches } from './composables/useDeployWatch'
import { clearToasts } from './composables/useToast'
import { errorCode, errorText } from './composables/utils'
import LoginView from './components/LoginView.vue'
import PostListView from './components/PostListView.vue'
import ToastHost from './components/ToastHost.vue'
import EditorSkeleton from './components/EditorSkeleton.vue'
import { installWriterStyles } from './styles'

// 写作台的全局样式不进博客的公共样式文件，打开写作台时才写进页面
installWriterStyles()

const loadEditor = () => import('./components/EditorView.vue')
// 编辑页带着很大的正文编辑器，打开编辑页时才下载
const EditorView = defineAsyncComponent({
  loader: loadEditor,
  loadingComponent: defineComponent(() => () => h(EditorSkeleton, { withBar: true })),
  errorComponent: defineComponent(
    () => () => h('p', { class: 'wr-load-failed', role: 'alert' }, '编辑器没有加载出来，请检查网络后刷新页面。')
  ),
  delay: 120
})

/** 本地测试模式：这个标签页里刷新页面还是用本地测试仓库 */
const MOCK_FLAG = 'blog-writer:use-mock'

const { theme } = useData<ThemeConfig>()
const target = useWriterTarget()
const siteTitle = computed(() => theme.value.title || '博客')
const allowLocal = isLocalHost()

type Phase = 'starting' | 'login' | 'ready' | 'failed'
const phase = ref<Phase>('starting')
const session = shallowRef<WriterSession | null>(null)
provideSession(session)

const busy = ref<'token' | 'local' | null>(null)
const loginError = ref('')
const localError = ref('')
const failedMessage = ref('')

const { route, viewKey } = useHashRouter()

async function connect(backend: WriterBackend, extra: Partial<WriterSession> = {}) {
  const viewer = await backend.verify()
  const t: WriterTarget = backend.target ?? target.value
  session.value = { backend, viewer, target: t, logout, ...extra }
  phase.value = 'ready'
}

async function loginWithToken(token: string) {
  busy.value = 'token'
  loginError.value = ''
  try {
    await connect(createGitHubBackend(target.value, token))
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
    sessionStorage.removeItem(MOCK_FLAG)
  } catch (err) {
    loginError.value = errorText(err)
  } finally {
    busy.value = null
  }
}

async function loginLocal() {
  if (!allowLocal) return
  busy.value = 'local'
  localError.value = ''
  try {
    // 都用动态 import：线上网站不会下载模拟仓库和文章原文
    const [{ createMockBackend }, { loadLocalSeed }] = await Promise.all([
      import('./lib/mock'),
      import('./composables/localSeed')
    ])
    const seed = await loadLocalSeed()
    await connect(createMockBackend(target.value, seed), { resetMock })
    sessionStorage.setItem(MOCK_FLAG, '1')
  } catch (err) {
    sessionStorage.removeItem(MOCK_FLAG)
    localError.value = errorText(err)
    phase.value = 'login'
  } finally {
    busy.value = null
  }
}

/**
 * 清空本地测试仓库（存满了、或者想从头再测一遍时用）：
 * 模拟仓库换回博客现有的文章，本机的稿子和图片也清掉（它们是在旧的模拟仓库上写的），回到文章列表
 */
async function resetMock() {
  const { resetMockRepo } = await import('./lib/mock')
  resetMockRepo()
  const all = await listDrafts().catch(() => [])
  await Promise.allSettled(all.flatMap((d) => [deleteDraft(d.key), deleteImages(d.imageIds ?? [])]))
  stopDeployWatches()
  resetPostIndex()
  session.value = null
  phase.value = 'starting'
  replace('#/')
  await loginLocal()
}

/** 界面测试用：只在 localhost、地址带 ?fake=1、页面上注入了 window.__WRITER_FAKE_BACKEND__ 时生效 */
function fakeBackend(): WriterBackend | null {
  if (!isLocalHost() || new URLSearchParams(location.search).get('fake') !== '1') return null
  const fake = (window as unknown as { __WRITER_FAKE_BACKEND__?: unknown }).__WRITER_FAKE_BACKEND__
  if (typeof fake === 'function') return fake(target.value) as WriterBackend
  return (fake as WriterBackend | undefined) ?? null
}

async function start() {
  phase.value = 'starting'
  failedMessage.value = ''
  try {
    const fake = fakeBackend()
    if (fake) return await connect(fake)
  } catch (err) {
    loginError.value = errorText(err)
    phase.value = 'login'
    return
  }

  // 这个标签页里选过本地测试仓库：刷新后接着用；打不开就回到登录页，显示原因
  if (allowLocal && sessionStorage.getItem(MOCK_FLAG) === '1') {
    await loginLocal()
    return
  }

  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (!token) {
    phase.value = 'login'
    return
  }
  try {
    await connect(createGitHubBackend(target.value, token))
  } catch (err) {
    const code = errorCode(err)
    if (code === 'unauthorized' || code === 'forbidden') {
      // 令牌过期了或者权限不够，要换一个
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      loginError.value = errorText(err)
      phase.value = 'login'
    } else {
      // 网络不通、仓库或分支找不到之类：令牌留着，可以重试
      failedMessage.value = errorText(err)
      phase.value = 'failed'
    }
  }
}

function logout() {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
  sessionStorage.removeItem(MOCK_FLAG)
  stopDeployWatches()
  clearToasts()
  resetPostIndex()
  session.value = null
  loginError.value = ''
  localError.value = ''
  phase.value = 'login'
  replace('#/')
}

void start()

// 写作台总是浅色：打开时去掉博客深色模式的 dark（编辑器里用到的 VitePress 样式也跟着变浅），离开时还原
let hadDark = false
onMounted(() => {
  const html = document.documentElement
  hadDark = html.classList.contains('dark')
  html.classList.remove('dark')
})
onBeforeUnmount(() => {
  if (hadDark) document.documentElement.classList.add('dark')
})

// 切换页面时回到顶部
watch(viewKey, () => window.scrollTo(0, 0))

// 登录后，空闲时先把编辑页下载好，点进去更快
watch(phase, (p) => {
  if (p !== 'ready') return
  const idle = (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback
  const prefetch = () => void loadEditor().catch(() => {})
  if (idle) idle(prefetch)
  else setTimeout(prefetch, 1500)
})

// 编辑页自己设置标题，其他页面用「写作台 | 博客名」
watch(
  [phase, () => route.value.name],
  ([p, name]) => {
    if (p !== 'ready' || name === 'list') document.title = `写作台 | ${siteTitle.value}`
  },
  { immediate: true }
)

const white = computed(() => phase.value === 'ready' && route.value.name !== 'list')
</script>

<template>
  <div class="wr-app" :class="{ 'is-white': white }">
    <div v-if="phase === 'starting'" class="wr-boot" role="status">
      <LoaderCircle class="wr-spin" :size="20" aria-hidden="true" />
      <span>正在连接…</span>
    </div>

    <LoginView
      v-else-if="phase === 'login'"
      :site-title="siteTitle"
      :target="target"
      :busy="busy"
      :error="loginError"
      :local-error="localError"
      :allow-local="allowLocal"
      @login="loginWithToken"
      @local="loginLocal"
    />

    <div v-else-if="phase === 'failed'" class="wr-boot">
      <div class="wr-boot__card" role="alert">
        <CircleAlert class="wr-boot__icon" :size="28" aria-hidden="true" />
        <h1 class="wr-boot__title">没有连上仓库</h1>
        <p class="wr-boot__msg">{{ failedMessage }}</p>
        <div class="wr-boot__actions">
          <button type="button" class="wr-btn wr-btn--primary" @click="start">重试</button>
          <button type="button" class="wr-btn wr-btn--secondary" @click="logout">退出登录</button>
        </div>
      </div>
    </div>

    <template v-else-if="session">
      <PostListView v-if="route.name === 'list'" />
      <EditorView v-else :key="viewKey" :route="route" />
    </template>

    <ToastHost />
  </div>
</template>

