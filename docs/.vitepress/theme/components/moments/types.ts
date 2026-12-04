/* 即刻用到的类型。Node 端（数据加载）和浏览器端都用，这里不要引入 Vue。 */

/** 一张照片 */
export interface MomentImage {
  /** 大图地址，不含网站前缀，例如 /img/moments/2026/12/20261204-213000-a1b2-1.webp */
  src: string
  /** 小图地址（列表里的方格用），没有时用大图 */
  thumb?: string
  /** 大图的宽和高（像素），排版和看大图时要用 */
  width: number
  height: number
}

/** moments.data.ts 产出的一条即刻 */
export interface MomentData {
  /** 文件名去掉 .md，例如 20261204-213000-a1b2 */
  id: string
  /** 仓库里的路径，例如 docs/data/moments/2026/20261204-213000-a1b2.md，删除时用 */
  path: string
  /** 发布时间，北京时间 'YYYY-MM-DD HH:mm:ss' */
  date: string
  /** 发布时刻的毫秒时间戳，排序和算「几小时前」用 */
  timestamp: number
  images: MomentImage[]
  /** 地点，没写时没有这一项 */
  location?: string
  /** 正文渲染成的 HTML（不认 HTML 标签，写了也只会原样显示成文字） */
  html: string
}

/** 刚在这个浏览器里发布、网站还没更新的一条：正文按原文显示，照片先用浏览器里的 */
export interface LocalMoment extends MomentData {
  /** 写的原文 */
  body: string
  /** 照片在浏览器里的地址（blob: 或仓库里的地址），和 images 一一对应 */
  local: { full: string[]; thumb: string[] }
}

/** moments-latest.data.ts 产出的：首页滚动条用的最近几条，只有文字 */
export interface MomentBrief {
  id: string
  date: string
  timestamp: number
  /** 纯文字，最多 60 个字 */
  text: string
  /** 带了几张照片 */
  photos: number
  location?: string
}
