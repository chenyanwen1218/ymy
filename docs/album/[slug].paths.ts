/*
 * 每个相册一个页面：/album/<网址名>，数据来自 docs/data/albums/<网址名>.yml。
 * params.album 是整个相册（照片列表只放在这个相册自己的页面里），params.title 是相册名。
 */
import { fileURLToPath } from 'node:url'
import { readAlbumsDir } from '../.vitepress/theme/components/album/readAlbums'

const dir = fileURLToPath(new URL('../data/albums', import.meta.url))

export default {
  paths() {
    return readAlbumsDir(dir).map((album) => ({ params: { slug: album.slug, title: album.title, album } }))
  }
}
