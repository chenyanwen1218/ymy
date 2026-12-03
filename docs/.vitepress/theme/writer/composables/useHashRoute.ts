/*
 * 写作台的页面切换，用地址栏的 hash：
 *   #/            文章列表
 *   #/new         新建（马上换成 #/new/<id>，刷新页面还是同一篇稿子）
 *   #/new/<id>    继续写一篇还没发布的新文章（本地稿子 new:<id>）
 *   #/edit/<网址名> 编辑仓库里已有的文章，例如 #/edit/hello-world
 *
 * VitePress 会拦截页面里 <a> 的点击；浏览器前进后退时，如果那条历史记录的 state 不是 null，它会重新加载页面。
 * 所以写作台里不用链接：切换页面用 location.hash（新的历史记录 state 是 null，VitePress 不管），
 * 替换当前地址用 history.replaceState，并且保留原来的 state。
 */
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { randomId } from './utils'

export type WriterRoute = { name: 'list' } | { name: 'new'; id: string } | { name: 'edit'; slug: string }

function safeDecode(s: string) {
  try {
    return decodeURI(s)
  } catch {
    return s
  }
}

export function parseHash(hash: string): WriterRoute {
  const h = hash.replace(/^#/, '')
  if (h === '/new' || h === '/new/') return { name: 'new', id: '' }
  let m = h.match(/^\/new\/([a-z0-9]+)\/?$/i)
  if (m) return { name: 'new', id: m[1].toLowerCase() }
  m = h.match(/^\/edit\/(.+?)\/?$/)
  if (m) {
    const slug = safeDecode(m[1]).replace(/^\/+/, '')
    if (slug) return { name: 'edit', slug }
  }
  return { name: 'list' }
}

export function hashOf(r: WriterRoute) {
  if (r.name === 'new') return r.id ? `#/new/${r.id}` : '#/new'
  if (r.name === 'edit') return `#/edit/${encodeURI(r.slug)}`
  return '#/'
}

/** 决定要不要重新创建页面组件：同一个 key 就是同一个页面 */
function viewKeyOf(r: WriterRoute) {
  if (r.name === 'new') return `new:${r.id}`
  if (r.name === 'edit') return `edit:${r.slug}`
  return 'list'
}

function normalize(hash: string) {
  const h = hash.startsWith('#') ? hash : '#' + hash
  return h === '#' ? '#/' : h
}

/** 当前页面 */
export const route = shallowRef<WriterRoute>({ name: 'list' })
/** 当前页面组件的 key。新文章发布后地址从 #/new/<id> 换成 #/edit/<网址名>，但还是同一个页面，key 不变 */
export const viewKey = ref('list')

/** 我们自己用 go() 切换时，期待的下一个 hash */
let expectedHash: string | null = null
/** 当前页面是从哪个 hash 用 go() 进来的；通过浏览器前进后退进来的就不知道（null） */
let cameFrom: string | null = null

function apply(r: WriterRoute, keepView = false) {
  if (r.name === 'new' && !r.id) {
    r = { name: 'new', id: randomId() }
    history.replaceState(history.state, '', hashOf(r))
  }
  route.value = r
  if (!keepView) viewKey.value = viewKeyOf(r)
}

function onHashChange() {
  const h = normalize(location.hash)
  if (expectedHash === null || normalize(expectedHash) !== h) cameFrom = null
  expectedHash = null
  apply(parseHash(h))
}

/** 在 WriterApp 里调用一次：读当前地址，开始监听 hashchange */
export function useHashRouter() {
  apply(parseHash(location.hash))
  onMounted(() => window.addEventListener('hashchange', onHashChange))
  onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange))
  return { route, viewKey }
}

/** 切换到另一个页面（会留下历史记录，浏览器的后退能回来） */
export function go(hash: string) {
  const from = normalize(location.hash)
  if (normalize(hash) === from) return
  cameFrom = from
  expectedHash = hash
  location.hash = hash
}

/** 替换当前地址（不留历史记录）。keepView：页面组件不重新创建 */
export function replace(hash: string, opts: { keepView?: boolean } = {}) {
  history.replaceState(history.state, '', normalize(hash))
  apply(parseHash(hash), opts.keepView)
}

/** 编辑页的「返回」：从列表点进来的就用浏览器后退（不多留一条历史记录），否则切换到列表 */
export function backToList() {
  if (cameFrom === '#/') history.back()
  else go('#/')
}
