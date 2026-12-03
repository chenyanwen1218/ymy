/*
 * 并行开发期间的构建检查（合并完成后删除）。
 * 用法：node scripts/agent-build.mjs <名字>
 * 多个人同时构建会互相覆盖 docs/.vitepress/.temp，所以这里用一个目录锁排队，
 * 每人的输出放在 .agent-dist/<名字>/。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const name = (process.argv[2] || 'anon').replace(/[^\w-]/g, '')
const root = path.resolve(import.meta.dirname, '..')
const lock = path.join(root, '.agent-build.lock')
const outDir = path.join('.agent-dist', name)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function acquire() {
  const start = Date.now()
  for (;;) {
    try {
      fs.mkdirSync(lock)
      fs.writeFileSync(path.join(lock, 'owner'), `${name} ${new Date().toISOString()}`)
      return
    } catch {
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 240_000) fs.rmSync(lock, { recursive: true, force: true })
      } catch {}
      if (Date.now() - start > 900_000) throw new Error('等待构建锁超过 15 分钟')
      await sleep(1000 + Math.random() * 1000)
    }
  }
}

await acquire()
let code = 1
try {
  console.log(`[agent-build] ${name} 开始构建 -> ${outDir}`)
  code = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['node_modules/vitepress/bin/vitepress.js', 'build', 'docs', '--outDir', outDir], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, MSYS_NO_PATHCONV: '1' }
    })
    child.on('close', resolve)
  })
} finally {
  fs.rmSync(lock, { recursive: true, force: true })
}
console.log(`[agent-build] ${name} ${code === 0 ? '构建成功' : '构建失败'}`)
process.exit(code ?? 1)
