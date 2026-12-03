/*
 * 写作台的固定路径。不依赖 Vue 和 VitePress，Node 里的测试脚本也能直接引用。由协调者维护。
 */

/** 文章放在仓库的哪个文件夹 */
export const POSTS_DIR = 'docs/posts'
/** 网站的 public 文件夹（里面的文件按原路径发布） */
export const PUBLIC_DIR = 'docs/public'
/** 写作台上传的图片放在仓库的哪个文件夹 */
export const UPLOAD_DIR = 'docs/public/img/uploads'
/** 上传的图片在文章里写成什么路径 */
export const UPLOAD_PUBLIC = '/img/uploads'
/** 令牌存在浏览器 localStorage 里用的名字 */
export const TOKEN_STORAGE_KEY = 'blog-writer:token'
/** 用模拟仓库测试时，存在 localStorage 里用的名字 */
export const MOCK_STORAGE_KEY = 'blog-writer:mock-repo'
