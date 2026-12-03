/* 路径换算：文章里写的图片地址 ↔ 仓库里的路径。由协调者维护 */
import { POSTS_DIR, PUBLIC_DIR } from '../constants'

/** docs/posts/a/b.md → a/b */
export function pathToSlug(path: string) {
  return path.replace(new RegExp(`^${POSTS_DIR}/`), '').replace(/\.md$/, '')
}

/** a/b → docs/posts/a/b.md */
export function slugToPath(slug: string) {
  return `${POSTS_DIR}/${slug}.md`
}

/** 网址里的名字只能用小写英文、数字和短横线，可以有子文件夹（用 / 分开） */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/

/**
 * 文章里写的图片地址对应仓库里的哪个文件。外链（http、data:、blob:）返回 null。
 * - 以 / 开头：在 public 文件夹里，例如 /img/a.webp → docs/public/img/a.webp
 * - 相对路径：相对这篇文章所在的文件夹，例如 ./assets/a.svg → docs/posts/assets/a.svg
 */
export function srcToRepoPath(src: string, postPath: string): string | null {
  const clean = src.trim().replace(/[?#].*$/, '')
  if (!clean || /^[a-z][a-z\d+.-]*:/i.test(clean) || clean.startsWith('//')) return null
  let decoded = clean
  try {
    decoded = decodeURI(clean)
  } catch {}
  if (decoded.startsWith('/')) return PUBLIC_DIR + decoded
  const parts = postPath.split('/').slice(0, -1)
  for (const seg of decoded.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }
  return parts.join('/')
}

/** 文章在线上网站的地址 */
export function postUrl(siteUrl: string, slug: string) {
  return siteUrl.replace(/\/*$/, '/') + 'posts/' + slug.split('/').map(encodeURIComponent).join('/')
}
