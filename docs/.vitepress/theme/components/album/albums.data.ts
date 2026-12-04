/*
 * 相册首页和侧栏用的数据：每个相册的名字、日期、张数、封面，加上最近的几张照片。
 * 每个页面都会带上这份数据，所以不放照片列表；单个相册的照片由 docs/album/[slug].paths.ts 放进那个相册自己的页面。
 */
import { readAlbumFiles } from './readAlbums'
import { latestPhotos, summarize, type AlbumIndexData } from './album'

declare const data: AlbumIndexData
export { data }

export default {
  // 相对这个文件：docs/data/albums/*.yml
  watch: ['../../../../data/albums/*.yml'],
  load(files: string[]): AlbumIndexData {
    const albums = readAlbumFiles([...files].sort())
    return { albums: albums.map(summarize), latest: latestPhotos(albums, 6) }
  }
}
