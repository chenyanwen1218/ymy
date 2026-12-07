import { defineBlogConfig } from './docs/.vitepress/theme/types'

/**
 * 博客设置，改这一个文件就够了。
 *
 * 图片路径以 / 开头时指向 docs/public 文件夹，
 * 比如 '/img/banner.jpg' 就是 docs/public/img/banner.jpg。
 * 换图：把你的图片放进 docs/public/img/，再把下面对应的路径改成你的文件名。
 */
export default defineBlogConfig({
  /* ---------- 站点 ---------- */
  title: '我的学习博客',
  description: '记录学习路上的笔记和思考',
  author: '博主',
  avatar: '/img/avatar.svg',
  /** 头像下面的一句话介绍 */
  bio: '一个正在认真学习的人',
  /** 建站日期，用来显示“本站已运行 N 天” */
  since: '2026-11-30',
  /**
   * 主题色：链接、按钮、高亮都用它。现在是从横幅里取的樱花粉。
   * 深色模式直接用这个颜色；浅色模式会自动调深，保证在浅色底上看得清。选一个偏亮的颜色。
   */
  themeColor: '#ee90b1',
  /** 站点网址。用 GitHub Actions 部署时会自动识别，一般留空；绑定了自定义域名可以填，例如 'https://blog.example.com/' */
  url: '',

  /* ---------- 首页横幅 ---------- */
  /**
   * 整站背景：true 时横幅的图片和视频铺满整个屏幕，固定不动，所有页面都在它上面滚动；
   * false 时只在首页第一屏显示（页脚背景也用它）
   */
  siteBackground: true,
  /** 横幅图片。有横幅视频时，它是视频加载出来之前先显示的那一帧 */
  banner: '/img/banner.webp',
  /** 横幅视频（动态壁纸），循环播放、没有声音。不要视频就删掉这一行或者写 '' */
  bannerVideo: '/img/banner.mp4',
  /** 手机上用的小一点的视频（屏幕宽度 900px 以下）。不写就用上面那个 */
  bannerVideoMobile: '/img/banner-mobile.mp4',
  /** 横幅图片是亮的还是暗的：'light' 亮图（站名用深色字），'dark' 暗图（站名用浅色字） */
  bannerTone: 'light',
  /** 站名放在哪：'center' 正中间，'bottom' 下方（图片正中间是人脸时用，免得挡住脸） */
  bannerText: 'bottom',
  /**
   * 横幅图片显示哪一部分。手机竖着看时只显示中间一窄条，人物不在正中间的话在这里调。
   * 写法同 CSS 的 object-position：'center' 正中间，'30% center' 偏左，'70% center' 偏右
   */
  bannerPosition: 'center',
  /** 横幅副标题，会一句一句打字显示 */
  subtitles: ['好好学习，天天向上', '写下来的知识才是自己的', '今天也要进步一点点'],

  /* ---------- 导航菜单 ----------
   * 一项写 { text, link, icon }；想收成下拉菜单，写 { text, icon, children: [...] }，children 里是普通的一项。
   */
  nav: [
    { text: '首页', link: '/', icon: 'home' },
    {
      text: '文章',
      icon: 'file',
      children: [
        { text: '归档', link: '/archives', icon: 'archive' },
        { text: '标签', link: '/tags', icon: 'tags' },
        { text: '分类', link: '/categories', icon: 'folder' },
        { text: '手写笔记', link: '/notebooks', icon: 'notebook-pen' }
      ]
    },
    {
      text: '生活',
      icon: 'coffee',
      children: [
        { text: '即刻', link: '/moments', icon: 'moments' },
        { text: '相册', link: '/album', icon: 'images' },
        { text: '心愿清单', link: '/wishes', icon: 'gift' }
      ]
    },
    { text: 'AI 手册', link: '/handbook', icon: 'book' },
    { text: '关于', link: '/about', icon: 'user' }
  ],

  /* ---------- 社交链接（横幅和头像卡片里的小图标） ---------- */
  social: [
    { icon: 'github', link: 'https://github.com/', title: 'GitHub' },
    { icon: 'mail', link: 'mailto:you@example.com', title: '邮箱' },
    { icon: 'rss', link: '/feed.xml', title: 'RSS 订阅' }
  ],
  /** 头像卡片上 “Follow Me” 按钮的链接，留空则不显示按钮 */
  followLink: 'https://github.com/',

  /* ---------- 侧栏公告 ---------- */
  announcement: '欢迎来到我的博客！这里记录我的学习笔记，有问题欢迎在文章下面留言。',

  /* ---------- 文章 ---------- */
  /** 首页每页显示几篇 */
  postsPerPage: 10,
  /** 没有设置封面的文章，从这里固定挑一张 */
  defaultCovers: [
    '/img/covers/cover-1.webp',
    '/img/covers/cover-2.webp',
    '/img/covers/cover-3.webp',
    '/img/covers/cover-4.webp',
    '/img/covers/cover-5.webp',
    '/img/covers/cover-6.webp'
  ],
  copyright: {
    license: 'CC BY-NC-SA 4.0',
    link: 'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans'
  },

  /* ---------- 评论（giscus） ----------
   * 1. 仓库设为公开，在仓库 Settings 里打开 Discussions
   * 2. 安装 giscus 应用：https://github.com/apps/giscus
   * 3. 打开 https://giscus.app/zh-CN 填入仓库名，把页面生成的 repo、repoId、category、categoryId 抄到下面
   * repoId 留空时不显示评论区。
   */
  comments: {
    repo: '',
    repoId: '',
    category: 'Announcements',
    categoryId: '',
    mapping: 'pathname',
    lang: 'zh-CN',
    reactionsEnabled: true,
    inputPosition: 'top'
  },

  /* ---------- 音乐播放器（左下角） ---------- */
  music: {
    enable: true,
    /** 方式一：网易云歌单。把 id 换成你自己歌单网址里的数字（music.163.com/#/playlist?id=这串数字） */
    meting: {
      server: 'netease',
      type: 'playlist',
      id: '3778678'
    },
    /** 方式二：自己列歌曲，填了就优先用这个。音频可以放在 docs/public/music/ 里，写成 '/music/xxx.mp3' */
    songs: [],
    autoplay: false,
    volume: 0.6
  },

  /* ---------- 网页写作台（打开 网站地址/write） ----------
   * 在写作台里发布的文章会提交到下面这个仓库的这个分支。
   * main：发布后网站会自动更新，一两分钟后就能看到。
   * 想先试用、不影响网站，可以改成别的分支名（例如 'writer-test'），第一次登录时会自动从 main 创建。
   */
  writer: {
    repo: 'chenyanwen1218/ymy',
    branch: 'main',
    /** 线上网站的地址，发布后用来打开文章 */
    siteUrl: 'https://chenyanwen1218.github.io/ymy/'
  },

  /* ---------- 看板娘（页面角落的 Live2D 小人） ---------- */
  live2d: {
    enable: true,
    /** 手机上（屏幕宽度 900px 以下）也显示，会小一点。不想在手机上显示就改成 false */
    mobile: true
  },

  /* ---------- 访问量统计（不蒜子） ---------- */
  busuanzi: true,

  /* ---------- 特效 ---------- */
  effects: {
    /** 首页横幅里飘落的樱花花瓣，false 关闭 */
    bannerPetals: true,
    /** 全站背景动画：'petals' 零星飘落的樱花花瓣，'lines' 原来的连线，'none' 关闭 */
    background: 'petals',
    /** 点击页面时冒出文字 */
    clickText: true,
    clickTexts: ['好好学习', '天天向上', '知识 +1', '经验 +1', '坚持', '加油']
  }
})
