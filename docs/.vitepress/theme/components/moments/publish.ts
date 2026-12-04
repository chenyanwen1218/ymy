/*
 * 博主发布、删除即刻（只在博主模式下用到，第一次用时才下载）。
 * 发布：这条即刻的 .md 和它的照片放在同一次提交里，要么全成功，要么全不生效。
 * 删除：同一次提交删掉 .md 和它自己的照片；示例里用的横幅这类公共图片不会删。
 * 提交以后网站大约 1 分钟后更新，所以页面上先把结果显示出来（见 pending.ts 和 MomentsFeed.vue）。
 */
import type { useOwner } from '../../composables/useOwner'
import { errorCode, errorText } from '../../writer/composables/utils'
import { randomHex } from '../../writer/lib/ids'
import { WriterError } from '../../writer/types'
import type { FileAddition } from '../../writer/types'
import { extOf, type PreparedPhoto } from './photos'
import { formatParts, timestampToBeijing } from './time'
import type { LocalMoment, MomentData, MomentImage } from './types'

export { errorText }

type Owner = ReturnType<typeof useOwner>

/** 即刻文件放在仓库的哪里：docs/data/moments/年/20261204-213000-a1b2.md */
const MOMENTS_DIR = 'docs/data/moments'
/** 照片放在哪里：docs/public/img/moments/年/月/，网站上的地址是 /img/moments/年/月/ */
const IMG_DIR = 'docs/public/img/moments'
const IMG_PUBLIC = '/img/moments'

/** 只删 docs/data/moments 下面的 .md（路径里没有 . 和 ..），数据写错了也不会误删别的东西 */
const SAFE_MD = /^docs\/data\/moments\/(?:[\w-]+\/)*[\w-]+\.md$/

/** 开头两行 --- 之间的部分（front matter） */
const FRONT_MATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

const pad = (n: number) => String(n).padStart(2, '0')

/** 提交说明里的摘要：正文的前 20 个字（去掉加粗、链接这些记号），没有文字时写几张照片 */
function summary(text: string, photos: number): string {
  const plain = text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = Array.from(plain)
  if (chars.length) return chars.length > 20 ? chars.slice(0, 20).join('') + '…' : chars.join('')
  return photos ? `${photos} 张照片` : '（没有文字）'
}

/** 地点只要一行，去掉换行之类的控制字符 */
function cleanLocation(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, 40)
}

/** 生成 .md 的全文。日期不加引号（和文章一样）；地点用 JSON 的写法加引号，里面有冒号、# 之类的也不会出错 */
function momentFile(date: string, images: MomentImage[], location: string, body: string): string {
  const lines = ['---', `date: ${date}`]
  if (images.length) {
    lines.push('images:')
    for (const img of images) {
      lines.push(`  - src: ${img.src}`)
      if (img.thumb) lines.push(`    thumb: ${img.thumb}`)
      lines.push(`    width: ${img.width}`, `    height: ${img.height}`)
    }
  }
  if (location) lines.push(`location: ${JSON.stringify(location)}`)
  lines.push('---')
  return lines.join('\n') + '\n' + (body ? `\n${body}\n` : '')
}

/**
 * 发一条即刻，返回页面上先显示的那一条（照片用浏览器里的，网站更新以后换成网站上的）。
 * 失败时抛 WriterError，message 可以直接给用户看。
 */
export async function publishMoment(
  owner: Owner,
  input: { text: string; location: string; photos: PreparedPhoto[] }
): Promise<LocalMoment> {
  const body = input.text.replace(/\r\n?/g, '\n').replace(/\s+$/, '').replace(/^\s*\n/, '')
  const location = cleanLocation(input.location)
  if (!body.trim() && !input.photos.length) throw new WriterError('invalid', '写点什么，或者加一张照片再发吧。')
  if (input.photos.length > 9) throw new WriterError('invalid', '一条最多 9 张照片。')

  const now = Date.now()
  const p = timestampToBeijing(now)
  const id = `${p.y}${pad(p.mo)}${pad(p.d)}-${pad(p.h)}${pad(p.mi)}${pad(p.s)}-${randomHex(4)}`
  const path = `${MOMENTS_DIR}/${p.y}/${id}.md`
  const month = `${p.y}/${pad(p.mo)}`

  const additions: FileAddition[] = []
  const images: MomentImage[] = input.photos.map((photo, i) => {
    const name = `${id}-${i + 1}`
    const image: MomentImage = { src: `${IMG_PUBLIC}/${month}/${name}.${extOf(photo.full)}`, width: photo.width, height: photo.height }
    additions.push({ path: `${IMG_DIR}/${month}/${name}.${extOf(photo.full)}`, content: photo.full })
    if (photo.thumb) {
      image.thumb = `${IMG_PUBLIC}/${month}/${name}-thumb.${extOf(photo.thumb)}`
      additions.push({ path: `${IMG_DIR}/${month}/${name}-thumb.${extOf(photo.thumb)}`, content: photo.thumb })
    }
    return image
  })
  const date = formatParts(p)
  additions.unshift({ path, content: momentFile(date, images, location, body) })

  await owner.commit({ message: `发布即刻：${summary(body, images.length)}`, additions })

  const full = input.photos.map((photo) => URL.createObjectURL(photo.full))
  const thumb = input.photos.map((photo, i) => (photo.thumb ? URL.createObjectURL(photo.thumb) : full[i]))
  const moment: LocalMoment = { id, path, date, timestamp: now, images, html: '', body, local: { full, thumb } }
  if (location) moment.location = location
  return moment
}

/**
 * 这条即刻自己的照片：front matter 里写到的、在 /img/moments/年/月/ 下面、文件名以这条即刻的 id 开头的。
 * 发布时照片都是这样起名的；手动放进去、别的地方也在用的图片（例如示例用的横幅）不算，不会删。
 */
function ownPhotos(text: string, id: string): string[] {
  const block = FRONT_MATTER.exec(text)?.[1] ?? ''
  const safeId = id.replace(/[^\w-]/g, '')
  if (!safeId) return []
  const re = new RegExp(`/img/moments/\\d{4}/\\d{2}/${safeId}-[\\w-]*\\.(?:webp|jpe?g|png|gif|avif)(?![\\w.-])`, 'gi')
  return [...new Set((block.match(re) ?? []).map((src) => 'docs/public' + src))]
}

/**
 * 删除一条即刻和它自己的照片（同一次提交）。
 * 返回 'deleted'：删好了；'gone'：仓库里已经没有这条了（比如刚在别的设备上删过），什么都没做。
 * 失败时抛 WriterError。
 */
export async function deleteMoment(owner: Owner, m: MomentData): Promise<'deleted' | 'gone'> {
  if (!SAFE_MD.test(m.path)) throw new WriterError('invalid', `这条即刻的文件路径不对（${m.path}），没有删除。`)
  // 先记下分支现在的位置，再读文件：提交时分支被别处改过就失败，不会删错
  const head = await owner.headOid()
  const file = await owner.readFile(m.path)
  if (!file) return 'gone'
  const own = ownPhotos(file.text, m.id)
  const message = `删除即刻：${summary(file.text.replace(FRONT_MATTER, ''), m.images.length)}`
  try {
    await owner.commit({ message, additions: [], deletions: [m.path, ...own], expectedHeadOid: head })
  } catch (e) {
    // 有照片已经被手动删掉了（整次提交会失败）：只删 .md，剩下的照片留着也不碍事
    if (!own.length || errorCode(e) !== 'not_found') throw e
    await owner.commit({ message, additions: [], deletions: [m.path] })
  }
  return 'deleted'
}
