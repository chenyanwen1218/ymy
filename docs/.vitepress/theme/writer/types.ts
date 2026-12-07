/*
 * 网页写作台共用的类型。数据层（lib/）、编辑器（editor/）、界面（WriterApp.vue 和 components/）都按这里的约定来。
 * 这个文件由协调者维护，各模块不要直接改；需要改的话在报告里提出来。
 */

/** 写作台要读写的仓库和分支 */
export interface WriterTarget {
  owner: string
  repo: string
  /** 发布时提交到的分支，例如 main 或者试用期间的 writer-test */
  branch: string
  /** 线上网站地址，以 / 结尾，例如 https://chenyanwen1218.github.io/ymy/ */
  siteUrl: string
  /** 提交到这个分支会不会更新网站（只有 main 会触发部署） */
  deploys: boolean
}

/** 文章开头的信息（front matter）里写作台认识的字段 */
export interface PostMeta {
  title: string
  /** 发布时间，'YYYY-MM-DD HH:mm:ss'，按北京时间理解，不带时区；空字符串表示文章里没写（例如关于页） */
  date: string
  /** 更新时间，格式同上；空表示没有 */
  updated?: string
  tags: string[]
  categories: string[]
  /** 封面路径，不含网站前缀，例如 /img/uploads/2026/12/abc.webp；空表示用默认封面 */
  cover?: string
  /** 简介（首页卡片上的摘要）；空表示自动截取正文开头 */
  description?: string
  /** 置顶权重；空或 0 表示不置顶 */
  sticky?: number
  /** true：草稿，不在网站上显示 */
  draft: boolean
  /** false：关闭这篇文章的评论 */
  comments: boolean
}

/** 拆开后的一篇文章 */
export interface ParsedPost {
  meta: PostMeta
  /** 写作台不认识的其他 front matter 字段，原样保留，保存时写回去 */
  extra: Record<string, unknown>
  /** 正文 Markdown，不含 front matter */
  body: string
}

/** 仓库里的一篇文章 */
export interface RemotePost {
  /** 仓库里的路径，例如 docs/posts/hello-world.md */
  path: string
  /** 网址里的名字：相对 docs/posts 的路径去掉 .md，例如 hello-world */
  slug: string
  /** 文件的 blob sha，用来判断有没有被别处改过 */
  sha: string
  /** 文件全文（含 front matter） */
  text: string
}

/** 浏览器里自动保存、还没发布的稿子 */
export interface LocalDraft {
  /** 已有文章用它的 path；新文章是 'new:' 加一个随机 id */
  key: string
  /** 网址里的名字。新文章发布前可以改；已有文章不能改 */
  slug: string
  /** 开始编辑时仓库里这篇文章的 sha，新文章为 null。发布时用来检查别处有没有改过 */
  baseSha: string | null
  post: ParsedPost
  /** 这篇稿子里还没上传的图片 id（PendingImage.id） */
  imageIds: string[]
  /** 最后一次自动保存的时间（毫秒） */
  updatedAt: number
}

/** 粘贴或拖进来、还没随文章一起上传的图片 */
export interface PendingImage {
  id: string
  /** 压缩后的图片 */
  blob: Blob
  /** 发布时上传到仓库的路径，例如 docs/public/img/uploads/2026/12/abc.webp */
  repoPath: string
  /** 写进文章里的地址，例如 /img/uploads/2026/12/abc.webp */
  src: string
  createdAt: number
  /**
   * 和这张图片一起上传的文件：发布时只要这张图片还在文章里，就连同它们一起提交（它们自己不会出现在文章里）。
   * 文章里插的手写页用它：图片是整页的位图 docs/public/ink/drawings/<名字>.<扩展名>，
   * 一起上传的有 <名字>.json（接着改用）、<名字>.svg（网站上显示用），还有手写页里插的、还没上传的图片（docs/public/ink/images/…）
   */
  companions?: { repoPath: string; blob: Blob }[]
}

/** 一次提交里新增或修改的文件 */
export interface FileAddition {
  /** 仓库里的路径 */
  path: string
  /** 文本内容（按 UTF-8 写入），或者二进制（图片） */
  content: string | Blob
}

export interface CommitResult {
  /** 新提交的 oid（sha） */
  oid: string
  /** 在 GitHub 上查看这次提交的地址 */
  url: string
}

/**
 * 某次提交之后网站的部署进度。
 * none：这个分支不会触发部署（例如 writer-test）；unknown：查不到。
 */
export type DeployState = 'pending' | 'running' | 'success' | 'failure' | 'none' | 'unknown'

/** 登录的 GitHub 用户 */
export interface WriterViewer {
  login: string
  name: string | null
  avatarUrl: string
}

/** 和 GitHub（或本地模拟的仓库）打交道的接口。lib/github.ts 和 lib/mock.ts 都实现它 */
export interface WriterBackend {
  readonly mode: 'github' | 'mock'
  readonly target: WriterTarget
  /** 检查令牌能不能用、有没有这个仓库的写权限；不行就抛出 WriterError */
  verify(): Promise<WriterViewer>
  /** 列出 docs/posts 下所有 .md（包括子文件夹），带全文 */
  listPosts(): Promise<RemotePost[]>
  /** 读一个文件；不存在时返回 null */
  readFile(path: string): Promise<{ text: string; sha: string } | null>
  /**
   * 一次提交多个文件的新增、修改和删除，要么全成功要么全不生效。
   * 给了 expectedHeadOid 时，如果分支在这期间被别处改过就失败，抛出 code 为 conflict 的 WriterError
   */
  commit(input: {
    message: string
    additions: FileAddition[]
    deletions?: string[]
    expectedHeadOid?: string
  }): Promise<CommitResult>
  /** 分支最新一次提交的 oid */
  headOid(): Promise<string>
  /** 某次提交触发的网站部署进度 */
  deployState(commitOid: string): Promise<DeployState>
  /** 仓库里一个文件在浏览器里直接显示用的地址（图片预览用） */
  rawUrl(repoPath: string): string
}

export type WriterErrorCode =
  | 'unauthorized' // 令牌无效或过期
  | 'forbidden' // 令牌没有这个仓库的写权限
  | 'not_found' // 仓库、分支或文件不存在
  | 'conflict' // 分支在这期间被别处改过
  | 'invalid' // 填写有误：没写标题、网址名字不合格或被占用、图片不能用、文章开头的信息写错了
  | 'rate_limited' // 请求太多，被 GitHub 限制
  | 'network' // 网络不通
  | 'unknown'

/** 写作台的错误，message 是可以直接给用户看的中文说明 */
export class WriterError extends Error {
  readonly code: WriterErrorCode
  constructor(code: WriterErrorCode, message: string) {
    super(message)
    this.name = 'WriterError'
    this.code = code
  }
}
