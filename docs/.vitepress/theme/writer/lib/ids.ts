/* 随机 id 和随机文件名 */

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

function randomBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(n)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

/** 小写字母和数字组成的随机串，图片文件名用 */
export function randomName(length = 8): string {
  let s = ''
  for (const b of randomBytes(length)) s += ALPHABET[b % ALPHABET.length]
  return s
}

/**
 * 随机 id（UUID 格式）。crypto.randomUUID 只在 https 或 localhost 下有，
 * 用局域网地址（http://192.168.x.x）在手机上打开时没有，这时自己拼一个。
 */
export function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = randomBytes(16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 40 位十六进制，模拟仓库里当作提交的 oid */
export function randomHex(length = 40): string {
  return Array.from(randomBytes(Math.ceil(length / 2)), (x) => x.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length)
}
