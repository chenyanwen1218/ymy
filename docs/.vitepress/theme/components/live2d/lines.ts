/*
 * 看板娘的台词。想改她说的话，改这个文件就行。
 * 每句尽量短（对话框最宽 240px，两三行以内）；只能写纯文字，写了 HTML 也会原样显示出来。
 */

/** 按时间打招呼：[从几点, 到几点（不含）, 台词] */
const GREETINGS: [number, number, string][] = [
  [5, 7, '早上好！一日之计在于晨，今天也要元气满满哦～'],
  [7, 11, '上午好！趁着精神好，学点新东西吧'],
  [11, 13, '中午好！记得按时吃饭，吃饱了才有力气学习'],
  [13, 17, '下午好！困了就喝口水、伸个懒腰再继续吧'],
  [17, 19, '傍晚好！今天的晚霞是不是也很好看？'],
  [19, 22, '晚上好！今天过得怎么样呀？'],
  [22, 24, '这么晚了还在学习呀，别熬太晚哦'],
  [0, 5, '已经是深夜啦，熬夜对身体不好，早点睡吧']
]

export function greeting(now = new Date()) {
  const h = now.getHours()
  return GREETINGS.find(([from, to]) => h >= from && h < to)?.[2] ?? '你好呀～'
}

/** 离开页面一会儿再回来 */
export const WELCOME_BACK = ['欢迎回来～', '欢迎回来！刚刚去哪儿啦？', '欢迎回来～我一直在这儿等你哦']

/** 复制文字时 */
export const COPY = '复制了什么呀？记得注明出处哦'

/** 连续看了半小时 */
export const REST = '已经看了半小时啦，起来走走、让眼睛休息一下吧'

/** 点她的时候 */
export const POKE = [
  '诶？找我有什么事吗？',
  '再戳我就要害羞了啦……',
  '今天的你也很努力呢，摸摸头～',
  '听说樱花飘落的速度是每秒五厘米哦',
  '等樱花开了，一起去看吧！',
  '学累了就看看窗外，说不定有樱花飘过呢',
  '嘿嘿，被你发现我在偷看了',
  '我会一直在这里陪着你的',
  '笑一个嘛，你笑起来最好看了',
  '风里好像有樱花的味道呢',
  '要记得喝水哦，照顾好自己',
  '每天进步一点点，就已经很了不起啦'
]

/** 点「说句话」的时候 */
export const CHAT = [
  '写下来的知识才是自己的，记得做笔记哦',
  '遇到不会的地方别着急，慢慢来比较快',
  '今天学到了什么新东西？也教教我吧',
  '樱花一年只开一个星期左右，美好的时光要好好珍惜呀',
  '看不懂的文章多读两遍，说不定就懂啦',
  '坐久了记得站起来，伸个懒腰～',
  '按 Ctrl + K 可以搜索文章，偷偷告诉你的哦',
  '右下角那个月亮（太阳）按钮可以切换浅色和深色，晚上看深色更舒服',
  '粉粉的樱花，配上认真学习的你，刚刚好',
  '今天也要好好吃饭、好好睡觉哦'
]

/** 收起来、召唤出来的时候 */
export const BYE = '那我先躲起来啦，想我的时候点「召唤看板娘」就好～'
export const SUMMONED = '我回来啦！今天也请多多指教～'

/** 鼠标移到页面上的按钮时 */
export const HOVER = {
  brand: '点这里可以回到首页哦',
  search: '想找哪篇文章？按 Ctrl + K 也能打开搜索哦',
  toDark: '天黑了的话，换成深色模式会更护眼哦',
  toLight: '要换回樱花粉的浅色模式吗？',
  music: '要听首歌吗？点一下封面就能播放～',
  musicPlaying: '这首歌真好听，我也跟着哼两句～',
  toTop: '要回到顶部吗？我送你上去～',
  readMode: '打开阅读模式，可以更专心地看文章哦'
}

/** 鼠标移到导航里的链接时，按链接地址（blog.config.ts 里 nav 的 link）找台词 */
const NAV: Record<string, string> = {
  '/': '回首页看看最新的文章吧',
  '/archives': '按时间翻翻以前写过的文章吧',
  '/tags': '按标签找文章，很方便哦',
  '/categories': '文章都按分类整理好啦',
  '/moments': '这里是博主的碎碎念，去看看吧～',
  '/album': '相册里有好看的照片哦',
  '/wishes': '这是博主的心愿清单，说不定你能帮上忙呢',
  '/handbook': '一起来读 AI 手册，学学大模型吧',
  '/about': '想多了解一点博主吗？'
}

export function navLine(link: string, text: string) {
  return NAV[link] ?? `要去「${text}」看看吗？`
}

/** 导航里的下拉菜单，例如「文章」 */
export function groupLine(text: string, children: string[]) {
  return children.length ? `「${text}」里有${children.join('、')}，点开看看吧` : navLine('', text)
}

/** 随机挑一句，不和上一次挑到的重复 */
const lastPicked = new WeakMap<string[], number>()
export function pick(list: string[]) {
  if (list.length < 2) return list[0] ?? ''
  const prev = lastPicked.get(list)
  let i: number
  if (prev === undefined) i = Math.floor(Math.random() * list.length)
  else {
    i = Math.floor(Math.random() * (list.length - 1))
    if (i >= prev) i++
  }
  lastPicked.set(list, i)
  return list[i]
}
