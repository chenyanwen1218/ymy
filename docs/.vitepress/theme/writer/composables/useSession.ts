/* 登录后的状态：用哪个后端（GitHub 或本地模拟仓库）、登录的是谁。WriterApp 提供，子组件用 useSession() 取 */
import { inject, provide, type InjectionKey, type ShallowRef } from 'vue'
import type { WriterBackend, WriterTarget, WriterViewer } from '../types'

export interface WriterSession {
  backend: WriterBackend
  viewer: WriterViewer
  target: WriterTarget
  /** 退出登录：清掉令牌，回到登录页 */
  logout: () => void
  /** 只在本地测试仓库：清空它，换回博客现有的文章 */
  resetMock?: () => Promise<void>
}

const SESSION_KEY: InjectionKey<ShallowRef<WriterSession | null>> = Symbol('writer-session')

export function provideSession(session: ShallowRef<WriterSession | null>) {
  provide(SESSION_KEY, session)
}

/** 只在登录后显示的组件里用。组件在退出登录时会被卸载，所以这里直接取当前的值 */
export function useSession(): WriterSession {
  const session = inject(SESSION_KEY)?.value
  if (!session) throw new Error('useSession() 只能在登录后的页面里用')
  return session
}
