/* 博客用到的类型。这个文件同时被 Node 端（配置、数据加载）和浏览器端使用，不要在这里引入 Vue。 */

/** 导航里的一项 */
export interface NavLink {
  text: string
  link: string
  /** 图标名，见 components/Icon.vue */
  icon?: string
}

/** 导航里的下拉菜单：电脑上鼠标移上去或点一下展开，手机抽屉菜单里是一组 */
export interface NavGroup {
  text: string
  icon?: string
  children: NavLink[]
}

export type NavItem = NavLink | NavGroup

export function isNavGroup(item: NavItem): item is NavGroup {
  return Array.isArray((item as NavGroup).children)
}

export interface SocialLink {
  /** 图标名：github、gitee、bilibili、zhihu、juejin、csdn、weibo、x、qq、wechat、leetcode、netease、youtube、telegram、mail、rss、link */
  icon: string
  link: string
  title?: string
}

export interface Song {
  name: string
  artist: string
  url: string
  cover?: string
  /** 歌词文件地址（.lrc） */
  lrc?: string
}

export interface GiscusConfig {
  repo: string
  repoId: string
  category: string
  categoryId: string
  mapping?: 'pathname' | 'url' | 'title' | 'og:title'
  lang?: string
  reactionsEnabled?: boolean
  inputPosition?: 'top' | 'bottom'
}

export interface MusicConfig {
  enable: boolean
  /** 自己列的歌曲；不为空时优先使用 */
  songs?: Song[]
  /** 通过 Meting 接口读取网易云等平台的歌单 */
  meting?: {
    server: 'netease' | 'tencent' | 'kugou' | 'baidu' | 'kuwo'
    type: 'playlist' | 'album' | 'song' | 'artist' | 'search'
    id: string
    /** 接口地址模板，:server :type :id :r 会被替换 */
    api?: string
  }
  autoplay?: boolean
  /** 0 ~ 1 */
  volume?: number
}

export interface EffectsConfig {
  /** 首页横幅里飘落的樱花花瓣 */
  bannerPetals: boolean
  /** 全站背景动画：petals 零星飘落的樱花花瓣，lines 连线，none 关闭 */
  background: 'petals' | 'lines' | 'none'
  /** 点击页面时冒出文字 */
  clickText: boolean
  clickTexts: string[]
}

/** 看板娘（Live2D）的设置 */
export interface Live2dConfig {
  enable: boolean
  /** 手机上（屏幕宽度 900px 以下）也显示 */
  mobile?: boolean
}

/** 网页写作台的设置 */
export interface WriterConfig {
  /** 仓库，例如 chenyanwen1218/ymy */
  repo: string
  /** 发布时提交到哪个分支 */
  branch: string
  /** 线上网站的地址（以 / 结尾），发布后用来打开文章 */
  siteUrl: string
}

export interface BlogConfig {
  title: string
  description: string
  author: string
  avatar: string
  bio: string
  /** 建站日期，YYYY-MM-DD */
  since: string
  /** 主题色 */
  themeColor: string
  /** 站点网址，部署到 GitHub Pages 时会自动识别 */
  url: string
  /** 横幅的图片和视频铺满整个网站当背景 */
  siteBackground?: boolean
  banner: string
  /** 横幅视频（动态壁纸），循环播放、没有声音 */
  bannerVideo?: string
  /** 手机上用的小一点的视频，不写就用 bannerVideo */
  bannerVideoMobile?: string
  /** 横幅图片是亮的还是暗的，决定站名用深色字还是浅色字 */
  bannerTone?: 'light' | 'dark'
  /** 站名放在横幅正中间还是下方 */
  bannerText?: 'center' | 'bottom'
  /** 横幅图片显示哪一部分，写法同 CSS 的 object-position，例如 'center'、'30% center' */
  bannerPosition?: string
  subtitles: string[]
  nav: NavItem[]
  social: SocialLink[]
  followLink?: string
  announcement: string
  postsPerPage: number
  defaultCovers: string[]
  comments: GiscusConfig
  music: MusicConfig
  writer?: WriterConfig
  live2d?: Live2dConfig
  busuanzi: boolean
  effects: EffectsConfig
  copyright: { license: string; link: string }
}

/** 浏览器端通过 useData().theme 拿到的配置：BlogConfig 加上 config.mts 里算出来的字段 */
export interface ThemeConfig extends BlogConfig {
  /** 完整站点地址（含 base，以 / 结尾），本地没配置时为空字符串 */
  siteUrl: string
  search?: unknown
}

export function defineBlogConfig(config: BlogConfig): BlogConfig {
  return config
}

/**
 * 标签名、分类名 → 网址里用的名字（Node 端生成页面和浏览器端拼链接共用，保证一致）。
 * 中文原样保留，只把网址里有特殊含义的字符换成 -，例如 Node.js → Node-js。
 */
export function termSlug(name: string): string {
  return (
    name
      .trim()
      .replace(/[\s/\\?#%.:*"<>|]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled'
  )
}

/** posts.data.ts 产出的单篇文章数据 */
export interface PostData {
  title: string
  /** 不含 base 的地址，例如 /posts/hello-world；渲染链接时用 withBase() */
  url: string
  /** 发布时间，按写在文章里的时间原样显示：YYYY-MM-DD HH:mm */
  date: string
  /** 用于排序 */
  timestamp: number
  /** 更新时间（front matter 的 updated），YYYY-MM-DD HH:mm */
  updated?: string
  tags: string[]
  categories: string[]
  /** 封面：文章自己设置的，或者从默认封面里按地址固定挑一张；不含 base */
  cover: string
  hasCover: boolean
  /** 纯文本摘要 */
  excerpt: string
  /** 置顶权重，0 表示不置顶 */
  sticky: number
  words: number
  /** 阅读时长（分钟） */
  readingTime: number
  comments: boolean
  draft: boolean
}

/** 转载文章的出处（front matter 的 source），由 scripts/import-handbook.mjs 写入 */
export interface ArticleSource {
  /** 原仓库名，例如 nageoffer/ai-handbook */
  name: string
  /** 原文地址 */
  url: string
  /** 许可协议，例如 Apache-2.0 */
  license: string
  /** 转载时做的改动 */
  changes?: string[]
}

/** handbook.data.ts 产出的「AI 手册」单篇文章数据 */
export interface HandbookItem {
  title: string
  /** 不含 base 的地址，例如 /handbook/rag/llm-basics/understanding-llm */
  url: string
  /** 大的分组，例如「RAG 系列」 */
  part: string
  /** 分组里的章节，例如「第一部分：大模型基础」，可能为空 */
  chapter: string
  /** 在整个手册里的顺序，从 1 开始 */
  order: number
  words: number
  /** 阅读时长（分钟） */
  readingTime: number
  source: ArticleSource
}

export type PageKind =
  | 'home'
  | 'post'
  | 'archives'
  | 'tags'
  | 'categories'
  | 'moments'
  | 'album'
  | 'album-detail'
  | 'wishes'
  | 'notebooks'
  | 'notebook'
  | 'handbook'
  | 'handbook-article'
  | 'writer'
  | 'page'
  | 'notfound'
