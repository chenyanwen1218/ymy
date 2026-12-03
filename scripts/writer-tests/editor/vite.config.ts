/*
 * 只服务编辑器测试页的 Vite 配置（不碰 VitePress 的开发服务器）。
 *   npx vite --config scripts/writer-tests/editor/vite.config.ts --port 5199 --strictPort
 * 然后打开 http://localhost:5199/playground.html
 */
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'

const here = import.meta.dirname
const root = path.resolve(here, '../../..')

export default defineConfig({
  root: here,
  plugins: [vue()],
  // 测试页要用 scripts/writer-fixtures 里的文章
  server: { fs: { allow: [root] }, host: '127.0.0.1' },
  clearScreen: false,
  logLevel: 'warn',
  optimizeDeps: {
    entries: [path.join(here, 'playground.html')],
  },
})
