/*
 * 测试的准备工作，每个测试文件第一行先引入它。
 * 写作台的代码按 Vite 的习惯写 import（'../types' 不带 .ts），Node 自己找不到，
 * 这里加一个解析钩子：找不到时补上 .ts 再试。所以测试文件里要用 await import() 引入写作台的模块。
 */
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (err) {
      if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(specifier + '.ts', context)
      throw err
    }
  }
})

/** 写作台代码所在的文件夹（file:// 地址），测试里 await import(lib('frontmatter')) */
export const LIB = new URL('../../docs/.vitepress/theme/writer/lib/', import.meta.url)
export const lib = (name: string) => new URL(`${name}.ts`, LIB).href
export const FIXTURES = new URL('../writer-fixtures/', import.meta.url)
