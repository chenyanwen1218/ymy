/*
 * 从 JPEG 照片的 EXIF 里读拍摄日期（DateTimeOriginal，没有时用 DateTimeDigitized），返回 YYYY-MM-DD。
 * 不用 DateTime：那是最后一次修改（例如修图）的时间，不是拍摄的时间。
 * 只读日期这一项，别的信息（地点、手机型号）不读也不上传：照片重新编码后 EXIF 就没了。
 */

const TAG_EXIF_IFD = 0x8769
const TAG_DATETIME_ORIGINAL = 0x9003
const TAG_DATETIME_DIGITIZED = 0x9004

export async function readExifDate(file: Blob): Promise<string | undefined> {
  const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let p = 2
  while (p + 4 <= bytes.length && bytes[p] === 0xff) {
    const marker = bytes[p + 1]
    const len = view.getUint16(p + 2)
    // SOS 之后是图像数据，EXIF 不会在后面
    if (marker === 0xda || len < 2) break
    if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(p + 4, p + 8)) === 'Exif') {
      return fromTiff(view, p + 10, Math.min(bytes.length, p + 2 + len))
    }
    p += 2 + len
  }
  return undefined
}

function fromTiff(view: DataView, start: number, end: number): string | undefined {
  if (start + 8 > end) return undefined
  const order = view.getUint16(start)
  const little = order === 0x4949
  if (!little && order !== 0x4d4d) return undefined
  const u16 = (at: number) => view.getUint16(start + at, little)
  const u32 = (at: number) => view.getUint32(start + at, little)
  const inRange = (at: number, size: number) => at >= 0 && start + at + size <= end

  /** 在一个 IFD 里找某个标签，返回这一项的位置（相对 TIFF 开头） */
  function find(ifd: number, tag: number): number | undefined {
    if (!inRange(ifd, 2)) return undefined
    const count = u16(ifd)
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12
      if (!inRange(entry, 12)) return undefined
      if (u16(entry) === tag) return entry
    }
    return undefined
  }

  function asciiAt(entry: number): string {
    const count = u32(entry + 4)
    const at = count > 4 ? u32(entry + 8) : entry + 8
    if (!inRange(at, count)) return ''
    let s = ''
    for (let i = 0; i < count; i++) {
      const c = view.getUint8(start + at + i)
      if (!c) break
      s += String.fromCharCode(c)
    }
    return s
  }

  const exifEntry = find(u32(4), TAG_EXIF_IFD)
  if (exifEntry === undefined) return undefined
  const exifIfd = u32(exifEntry + 8)
  let raw = ''
  for (const tag of [TAG_DATETIME_ORIGINAL, TAG_DATETIME_DIGITIZED]) {
    const entry = find(exifIfd, tag)
    if (entry !== undefined) raw = asciiAt(entry)
    if (raw) break
  }
  // 格式是 2026:12:04 10:30:00；没设置过时间的相机会写 0000:00:00
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(raw)
  if (!m) return undefined
  const [y, mo, d] = [+m[1], +m[2], +m[3]]
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return undefined
  return `${m[1]}-${m[2]}-${m[3]}`
}
