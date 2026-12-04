/*
 * Node 端：读 docs/data/moments 里的即刻文件，整理成页面用的数据，按时间从新到旧排。
 * moments.data.ts（即刻页）和 moments-latest.data.ts（首页滚动条）共用。
 *
 * 一条即刻一个文件：docs/data/moments/2026/20261204-213000-a1b2.md
 * ---
 * date: 2026-12-04 21:30:00        ← 北京时间，和文章一样
 * images:                          ← 可以不写；照片放在 docs/public/img/moments/年/月/
 *   - src: /img/moments/2026/12/20261204-213000-a1b2-1.webp
 *     thumb: /img/moments/2026/12/20261204-213000-a1b2-1-thumb.webp   ← 小图，可以不写
 *     width: 1600
 *     height: 1200
 * location: 杭州·西湖              ← 可以不写
 * ---
 * 正文，支持换行、链接、**加粗**、emoji。
 */
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { createMarkdownRenderer, type MarkdownRenderer } from 'vitepress'
import type { MomentData, MomentImage } from './types'
import { beijingToTimestamp, formatParts, parseParts, type Parts } from './time'
import { toPlainText } from '../../../utils/posts'

/** 读出来的一条：页面用的数据，加上正文的纯文字（首页滚动条用） */
export type MomentRecord = MomentData & { text: string }

interface SiteConfigLike {
  srcDir?: string
  markdown?: Record<string, unknown>
  site?: { base?: string }
  logger?: { warn(msg: string): void }
}

/** VitePress 解析好的站点配置（构建和开发时都有） */
function siteConfig(): SiteConfigLike {
  return ((globalThis as { VITEPRESS_CONFIG?: SiteConfigLike }).VITEPRESS_CONFIG ?? {}) as SiteConfigLike
}

let renderer: Promise<MarkdownRenderer> | undefined

/**
 * 渲染正文用的 markdown-it。
 * VitePress 1.6 把 markdown-it 打包在它自己里面，没有单独装这个包，所以借它的渲染器拿到 MarkdownIt 这个类，
 * 再自己建一个干净的：不认 HTML（写了 <script> 也只会原样显示成文字），不带 VitePress 给文章用的那些插件。
 * 参数和 VitePress 自己建渲染器时一样，谁先建都是同一个，不会影响文章的渲染。
 */
function markdown(): Promise<MarkdownRenderer> {
  return (renderer ??= (async () => {
    const cfg = siteConfig()
    const shared = await createMarkdownRenderer(cfg.srcDir ?? process.cwd(), cfg.markdown ?? {}, cfg.site?.base ?? '/', cfg.logger)
    const MarkdownIt = shared.constructor as new (preset: string, options: Record<string, unknown>) => MarkdownRenderer
    // breaks：手机上打的换行就是换行
    const md = new MarkdownIt('default', { html: false, linkify: true, breaks: true })
    md.linkify.set({ fuzzyLink: false })
    // 即刻里用不到标题、表格、缩进代码块和插图（照片放在 images 里），写了按普通文字显示
    md.disable(['heading', 'lheading', 'table', 'code', 'image'])

    // 站外链接在新标签页打开；站内链接（/ 开头）加上网站的前缀（部署在 /仓库名/ 下面时才不会坏）
    const base = (cfg.site?.base ?? '/').replace(/\/+$/, '')
    const open = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
    md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
      const token = tokens[idx]
      const href = token.attrGet('href') ?? ''
      if (/^https?:\/\//i.test(href)) {
        token.attrSet('target', '_blank')
        token.attrSet('rel', 'noopener noreferrer')
      } else if (href.startsWith('/') && !href.startsWith('//')) {
        token.attrSet('href', base + href)
      }
      return open(tokens, idx, options, env, self)
    }
    return md
  })())
}

function warn(file: string, msg: string) {
  const name = file.replace(/\\/g, '/').split('/data/moments/').pop()
  ;(siteConfig().logger ?? console).warn(`[blog] 即刻 ${name}：${msg}`)
}

/** front matter 里的 date：YAML 会把不带引号的时间读成 UTC 的 Date，用 UTC 的年月日时分秒取回写的原值 */
function dateParts(value: unknown): Parts | null {
  if (value instanceof Date && !Number.isNaN(+value)) {
    return {
      y: value.getUTCFullYear(),
      mo: value.getUTCMonth() + 1,
      d: value.getUTCDate(),
      h: value.getUTCHours(),
      mi: value.getUTCMinutes(),
      s: value.getUTCSeconds()
    }
  }
  return typeof value === 'string' ? parseParts(value) : null
}

/** 文件名开头的 20261204-213000 */
function partsFromName(id: string): Parts | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id)
  return m ? { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6] } : null
}

const isPath = (v: unknown): v is string => typeof v === 'string' && /^(\/[^\s]*|https?:\/\/\S+)$/.test(v.trim())
const size = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

function readImages(value: unknown, file: string): MomentImage[] {
  if (value == null) return []
  const list = Array.isArray(value) ? value : [value]
  const images: MomentImage[] = []
  list.forEach((item, i) => {
    const raw = typeof item === 'string' ? { src: item } : (item as Record<string, unknown> | null)
    if (!raw || !isPath(raw.src)) {
      warn(file, `第 ${i + 1} 张照片没写 src（照片地址），跳过了`)
      return
    }
    let width = size(raw.width)
    let height = size(raw.height)
    if (!width || !height) {
      warn(file, `第 ${i + 1} 张照片没写 width 和 height，先按 4:3 显示。写上照片的宽和高，看大图时比例才对`)
      width = 1600
      height = 1200
    }
    const image: MomentImage = { src: String(raw.src).trim(), width, height }
    if (isPath(raw.thumb)) image.thumb = String(raw.thumb).trim()
    images.push(image)
  })
  if (images.length > 9) warn(file, `有 ${images.length} 张照片，一条最多显示 9 张`)
  return images.slice(0, 9)
}

/** 读一个即刻文件；读不懂时返回 null（构建时会提示是哪个文件） */
async function readOne(file: string, withHtml: boolean): Promise<MomentRecord | null> {
  const norm = file.replace(/\\/g, '/')
  const id = path.basename(norm, '.md')
  const at = norm.lastIndexOf('/data/moments/')
  if (at < 0) return null
  let parsed: matter.GrayMatterFile<string>
  try {
    parsed = matter(fs.readFileSync(file, 'utf-8'))
  } catch (e) {
    warn(file, `开头的信息（front matter）写法有误，这一条先不显示：${String((e as Error)?.message ?? e).split('\n')[0]}`)
    return null
  }
  const fm = (parsed.data ?? {}) as Record<string, unknown>
  const parts = dateParts(fm.date) ?? partsFromName(id)
  if (!parts) {
    warn(file, '没写 date（发布时间），这一条先不显示。请在开头写上 date: 2026-12-04 21:30:00')
    return null
  }
  const body = parsed.content.replace(/\r\n?/g, '\n').trim()
  const location = fm.location == null ? '' : String(fm.location).trim()
  const moment: MomentRecord = {
    id,
    path: 'docs' + norm.slice(at),
    date: formatParts(parts),
    timestamp: beijingToTimestamp(parts),
    images: readImages(fm.images, file),
    html: withHtml && body ? (await markdown()).render(body) : '',
    text: toPlainText(body)
  }
  if (location) moment.location = location.slice(0, 60)
  return moment
}

/**
 * 读全部即刻，按时间从新到旧排（同一秒的按文件名）。
 * withHtml 为 false 时不渲染正文（首页滚动条只要纯文字）。
 */
export async function readMoments(files: string[], withHtml = true): Promise<MomentRecord[]> {
  const list = (await Promise.all(files.filter((f) => f.endsWith('.md')).map((f) => readOne(f, withHtml)))).filter(
    (m): m is MomentRecord => m !== null
  )
  return list.sort((a, b) => b.timestamp - a.timestamp || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
}

/** 截到 max 个字，多的用省略号（emoji 算一个字） */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text
}
