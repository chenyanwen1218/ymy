# 我的学习博客

基于 [VitePress](https://vitepress.dev/zh/)（Vue 3）搭建的个人学习博客，主题是自己写的，部署在 GitHub Pages 上。文章用 Markdown 写，推送到 GitHub 后网站会自动更新。

## 功能

- 首页文章列表（带封面），归档、标签、分类页面
- 站内搜索，中文可以搜（导航栏的搜索按钮，或者按 `Ctrl + K`，Mac 上是 `⌘ + K`，不在输入框里时也可以按 `/`）
- 数学公式（`$...$` 写行内公式，`$$...$$` 写独立公式）
- giscus 评论（评论保存在 GitHub 仓库的 Discussions 里）
- 音乐播放器（可以放网易云歌单）
- 访问量统计（不蒜子）
- 「生活」栏目：即刻（像朋友圈一样的短动态）、相册、心愿清单。在写作台登录过的浏览器打开这几页，页面上就有发布和修改的按钮，改动直接提交到仓库。数据放在 `docs/data/`
- 看板娘：右下角的 Live2D 角色桃濑日和（Live2D 官方示例模型），屏幕宽度 900px 以下默认不显示，设置在 `live2d`
- 「AI 手册」栏目：转载的 AI 学习资料，单独成栏，不混进首页和归档（见下面「AI 手册栏目」）
- 背景连线动画、点击页面冒出文字的特效
- 「樱花粉」配色：默认浅色（带一点粉的白底、深梅色的字、樱花粉点缀），也可以切换成深莓色的深色模式
- 首页横幅可以放动态壁纸（循环播放的视频），上面飘着樱花花瓣
- 站名和标题用霞鹜文楷，正文用系统黑体
- RSS 订阅（`feed.xml`）
- 推送到 GitHub 后用 GitHub Actions 自动部署到 GitHub Pages

几乎所有设置都在根目录的 `blog.config.ts` 里。

## 快速开始

1. 安装 [Node.js](https://nodejs.org/zh-cn)，版本 20 或以上（这个项目是用 Node.js 24 开发的）。装好后在终端运行 `node -v` 能看到版本号就行。
2. 在项目目录打开终端，安装依赖：

   ```bash
   npm install
   ```

3. 启动本地预览：

   ```bash
   npm run dev
   ```

   然后在浏览器打开终端里显示的地址（默认是 http://localhost:5173 ）。改了文章或设置，页面会自动刷新。按 `Ctrl + C` 停止。

## 写文章

### 用网页写作台写

打开 https://chenyanwen1218.github.io/ymy/write ，电脑、手机都能写，编辑方式和飞书文档差不多：

- 输入「/」插入标题、列表、提示块、代码块、表格、图片、公式；选中文字可以加粗、加链接；每段左边的手柄可以拖动换位置
- 标签、分类、封面、发布时间、置顶、草稿都在标题下面的属性里填
- 截图直接粘贴，图片会自动压缩，发布时上传到 `docs/public/img/uploads/`
- 一直自动保存在这个浏览器里，写好了点右上角「发布」

**登录**：用 GitHub 访问令牌。在 https://github.com/settings/personal-access-tokens/new 生成：Repository access 选 Only select repositories，只选 `ymy`；Repository permissions 里把 Contents 设成 Read and write；生成后复制，粘贴到写作台的登录框。令牌只存在当前浏览器里，相当于仓库的钥匙，不要发给别人，在公用电脑上用完记得退出。

**发布到哪**：`blog.config.ts` 里 `writer.branch` 是 `main`，在写作台里点「发布」，文章会直接提交到 main，一两分钟后博客就会更新。想先试用、不影响博客，可以把它改成别的分支名（例如 `writer-test`），这时发布的文章只进那个分支，写作台顶部会显示「试用中」；第一次登录时会自动从 main 创建这个分支。

在自己电脑上运行 `npm run dev` 后打开 http://localhost:5173/write ，登录页多一个「用本地测试仓库」：不用令牌，数据只存在浏览器里，适合试功能。写作台的代码在 `docs/.vitepress/theme/writer/`，测试用 `npm run test:writer`。

### 新建文章

运行下面的命令，标题可以带空格：

```bash
npm run new 我的第一篇笔记
```

它会在 `docs/posts/` 里新建一个 `.md` 文件，并在终端显示文件路径。文件名就是文章的网址：标题里有英文单词时用英文（例如 `npm run new Vue3 响应式原理` 生成 `vue3.md`），否则用日期时间（例如 `post-20261130-1530.md`）。同名文件已经存在时会在后面加 `-2`、`-3`，不会覆盖已有文章。文件名可以自己改成喜欢的英文名。

也可以直接在 `docs/posts/` 里手动新建 `.md` 文件，比如 `my-note.md`，网址就是 `/posts/my-note`。

### 文章开头的信息（front matter）

文件开头用两行 `---` 包住文章的信息：

```yaml
---
title: 文章标题
date: 2026-11-30 10:00:00
tags: [Vue, 前端]
categories: [学习笔记]
---
```

可以写的字段：

| 字段 | 作用 |
| --- | --- |
| `title` | 文章标题 |
| `date` | 发布时间，决定文章的排序，格式 `2026-11-30 10:00:00`，按北京时间写 |
| `updated` | 更新时间，可以不写 |
| `tags` | 标签，可以写多个，例如 `[Vue, 前端]` |
| `categories` | 分类，例如 `[学习笔记]` |
| `cover` | 封面图片，例如 `/img/my-cover.jpg`；不写就从默认封面里挑一张 |
| `description` | 首页卡片上显示的摘要；不写就截取正文开头 |
| `sticky` | 置顶，数字越大越靠前，例如 `1` |
| `draft` | 写 `true` 表示草稿，发布时不会出现 |
| `comments` | 写 `false` 关闭这篇文章的评论 |

`docs/posts/hello-world.md` 里有这些字段的示例，也演示了代码块、数学公式、提示块、表格等写法，可以打开对照着看。

### 摘要

正文里单独写一行 `<!-- more -->`，首页摘要就截到这里为止。写了 `description` 时优先显示 `description`。

### 图片

有两种放法：

1. 放在文章旁边，用相对路径引用。比如把图片放在 `docs/posts/assets/scope-chain.png`，文章里写：

   ```md
   ![作用域链示意图](./assets/scope-chain.png)
   ```

   `docs/posts/javascript-closure.md` 就是这样引用图片的。

2. 放在 `docs/public/` 里，用 `/` 开头的路径引用。比如图片在 `docs/public/img/my-cover.jpg`，就写 `/img/my-cover.jpg`。封面（`cover`）请用这种方式。

路径里不用写仓库名，部署到子路径时会自动处理。图片文件名建议用英文和数字。

### 草稿

在 front matter 里写 `draft: true`。草稿在 `npm run dev` 的本地预览里能看到，方便边写边看；运行 `npm run build` 或部署时会被排除，网站上看不到，也不会出现在搜索和 RSS 里。写完把这一行删掉或改成 `draft: false` 就会发布。

## 改设置

打开根目录的 `blog.config.ts`，里面每一项都有中文注释。各部分的作用：

| 部分 | 作用 |
| --- | --- |
| 站点 | 博客名称 `title`、描述 `description`、作者 `author`、头像 `avatar`、一句话介绍 `bio`、建站日期 `since`、主题色 `themeColor`、站点网址 `url` |
| 首页横幅 | 整站背景开关 `siteBackground`（`true` 时横幅的图片和视频铺满整个网站，所有页面都在它上面滚动；`false` 时只在首页第一屏显示），横幅图片 `banner`，横幅视频 `bannerVideo`（动态壁纸，不要就留空），图片是亮的还是暗的 `bannerTone`（决定站名用深色字还是浅色字），站名放在中间还是下方 `bannerText`（图片正中间是人脸时放下方），图片显示哪一部分 `bannerPosition`（人物不在正中间时用，手机上才看得到人物），横幅上逐句打字显示的副标题 `subtitles` |
| 导航菜单 | 顶部导航的菜单项 `nav`（文字、链接、图标）。几项收成一个下拉菜单时写成 `{ text, icon, children: [...] }` |
| 社交链接 | 横幅和头像卡片里的小图标 `social`，以及头像卡片上 “Follow Me” 按钮的链接 `followLink` |
| 侧栏公告 | 侧栏公告卡片的文字 `announcement` |
| 文章 | 首页每页显示几篇 `postsPerPage`、默认封面列表 `defaultCovers`、文章版权协议 `copyright` |
| 评论 | giscus 评论的参数 `comments`，见下面的 “开启评论” |
| 音乐播放器 | `music`：是否开启 `enable`、网易云歌单 `meting`、自己列的歌曲 `songs`、自动播放 `autoplay`、音量 `volume` |
| 看板娘 | `live2d`：是否开启 `enable`，手机上也显示 `mobile`。她说的话在 `docs/.vitepress/theme/components/live2d/lines.ts` 里改。用的是 Live2D 官方示例角色，按协议页脚会显示一段标注，开着看板娘时不要删 |
| 访问量统计 | `busuanzi`：`true` 显示，`false` 关闭 |
| 特效 | `effects`：首页横幅里飘落的樱花花瓣 `bannerPetals`，全站背景动画 `background`（`'petals'` 零星飘落的花瓣、`'lines'` 连线、`'none'` 关闭），点击冒字 `clickText`、冒出的文字 `clickTexts` |

`url` 一般留空：用 GitHub Actions 部署时会自动识别网址。只有绑定了自己的域名、或者想在本地 `npm run build` 时也生成 RSS，才需要填，例如 `'https://blog.example.com/'`。

主题色现在是从横幅里取的樱花粉 `#ee90b1`，要换就选一个偏亮的颜色。深色模式直接用它；浅色模式会自动调深，在浅色底上也看得清。

网站默认是浅色。访客点右下角的月亮按钮可以切到深色，浏览器会记住这个选择。想默认深色，就把 `docs/.vitepress/config.mts` 里的 `appearance: { initialValue: 'light' as 'dark' }` 改成 `appearance: 'dark'`；想跟随访客的系统设置，就改成 `appearance: true`。

站名和标题用的字体是[霞鹜文楷](https://github.com/lxgw/LxgwWenKai)（开源免费，SIL OFL 许可），随网站一起发布，浏览器只下载页面上用到的字。所有颜色、字体、尺寸都在 `docs/.vitepress/theme/styles/vars.css` 里。

## 换成自己的图片

现在的图片都是占位图，放在 `docs/public/` 里：

| 文件 | 用途 |
| --- | --- |
| `docs/public/img/banner.webp` | 整站背景（或首页横幅）的静态图，是视频的第一帧，视频加载出来之前先显示它 |
| `docs/public/img/banner.mp4` | 整站背景（或首页横幅）的视频，循环播放、没有声音，1920×1080 |
| `docs/public/img/banner-mobile.mp4` | 手机上用的小一点的视频，1280×720，屏幕宽度 900px 以下时用它 |
| `docs/public/img/covers/cover-1.webp` 到 `cover-6.webp` | 默认封面，没写 `cover` 的文章从这里固定挑一张。归档、标签、分类、AI 手册、关于这几个页面的顶图也用它们，写在各自 `.md` 文件开头的 `cover` 里，想换哪个就改哪个 |
| `docs/public/img/avatar.svg` | 头像 |
| `docs/public/favicon.svg` | 网站图标（浏览器标签页上的小图标） |

换横幅视频：把 mp4 文件放进 `docs/public/img/`，改 `bannerVideo` 的路径，再从视频里截第一帧做成图片，改 `banner` 的路径，这样视频淡入时不会跳一下。视频最好压缩到 2 MB 以内，首页打开才快。

换成 jpg、png、webp 都可以：把图片放进 `docs/public/img/`，再把 `blog.config.ts` 里对应的路径改成新文件名，比如 `banner: '/img/banner.jpg'`。换了扩展名一定要同步改路径。默认封面可以多于或少于 6 张，`defaultCovers` 里列几张就用几张。

网站图标的路径不在 `blog.config.ts` 里：最简单的做法是用同名的 SVG 文件替换 `docs/public/favicon.svg`。如果要换成 png 或 ico，需要把 `docs/.vitepress/config.mts` 和 `docs/.vitepress/utils/rss.ts` 里的 `favicon.svg` 改成新文件名。

## 部署到 GitHub Pages

项目里已经写好了自动部署的配置 `.github/workflows/deploy.yml`：每次把代码推送到 `main` 分支，GitHub 会自动构建网站并发布。第一次需要做下面几步。

### 1. 在 GitHub 新建仓库

登录 GitHub，点右上角的 “+” → “New repository”。仓库名有两种选择：

- 叫 `用户名.github.io`（把 “用户名” 换成你的 GitHub 用户名）：网址是 `https://用户名.github.io/`
- 叫别的名字，比如 `blog`：网址是 `https://用户名.github.io/blog/`

两种都不用改任何配置，网址会自动识别。仓库选 Public（免费账号的 GitHub Pages 需要公开仓库，评论功能也需要）。不要勾选添加 README 等文件，保持空仓库。

### 2. 把项目推送到仓库

需要先安装 [Git](https://git-scm.com/)。第一次用 Git 要先设置名字和邮箱：

```bash
git config --global user.name "你的名字"
git config --global user.email "你的邮箱"
```

然后在项目目录运行（把地址换成你的仓库地址，在仓库页面的 “Code” 按钮里可以复制）：

```bash
git init
git add .
git commit -m "第一次提交"
git branch -M main
git remote add origin https://github.com/用户名/仓库名.git
git push -u origin main
```

`node_modules` 和构建结果已经写在 `.gitignore` 里，不会被提交。

### 3. 打开 GitHub Pages

在仓库页面进入 Settings → Pages，在 Build and deployment 的 Source 里选 “GitHub Actions”。

### 4. 等待部署完成

进入仓库的 Actions 页面，能看到 “部署到 GitHub Pages” 正在运行，变成绿色的对勾就完成了，点进去可以看到网站地址。之后打开 `https://用户名.github.io/`（或 `https://用户名.github.io/仓库名/`）就能访问。

如果第一次推送时还没在第 3 步选好 GitHub Actions，那次运行会失败。选好后在 Actions 页面左侧点 “部署到 GitHub Pages”，再点右边的 “Run workflow” 手动运行一次就行。

### 以后更新

写完文章或改完设置，提交并推送：

```bash
git add .
git commit -m "新文章：我的第一篇笔记"
git push
```

推送后 Actions 会自动重新部署，运行完成后网站就更新了。

RSS 订阅地址是网址后面加 `feed.xml`，例如 `https://用户名.github.io/blog/feed.xml`。它在构建时生成，部署后就有；在本地运行 `npm run build` 时，如果 `blog.config.ts` 的 `url` 没填，会跳过生成并在终端提示。

## 开启评论（giscus）

评论用 [giscus](https://giscus.app/zh-CN)，评论内容保存在你仓库的 Discussions 里，访客用 GitHub 账号登录后评论。

1. 仓库必须是公开的（Public）。
2. 在仓库 Settings → General 的 Features 里勾选 Discussions。
3. 安装 giscus 应用：打开 https://github.com/apps/giscus ，点 Install，选择你的博客仓库。
4. 打开 https://giscus.app/zh-CN ，在 “仓库” 一栏填 `用户名/仓库名`，“Discussion 分类” 推荐选 Announcements。页面下方会生成一段代码，把里面的 `data-repo`、`data-repo-id`、`data-category`、`data-category-id` 分别抄到 `blog.config.ts` 的 `comments` 里的 `repo`、`repoId`、`category`、`categoryId`。
5. 提交并推送，文章下面就会出现评论区。

`repoId` 留空时不显示评论区。单篇文章不想要评论，在它的 front matter 里写 `comments: false`。

## 音乐和访问量

**音乐播放器**：在 `blog.config.ts` 的 `music.meting.id` 填网易云歌单的 id。在网页版网易云音乐打开你的歌单，地址栏里形如 `music.163.com/#/playlist?id=123456789`，`id=` 后面那串数字就是歌单 id。歌单要设为公开。也可以不用歌单，在 `music.songs` 里自己列歌曲，音频文件可以放在 `docs/public/music/`，写成 `'/music/xxx.mp3'`。

**访问量统计**：用的是不蒜子，不需要注册，`busuanzi: true` 就会显示。

这两项都依赖第三方的免费服务（读取歌单用的 Meting 接口、统计访问量的不蒜子），偶尔会变慢或打不开，这时只是音乐或数字显示不出来，不影响博客其他部分。不需要的话可以关掉：音乐把 `music.enable` 改成 `false`，访问量把 `busuanzi` 改成 `false`。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地预览，改了文件页面自动刷新 |
| `npm run build` | 生成网站文件，输出到 `docs/.vitepress/dist` |
| `npm run preview` | 在本地预览 `build` 生成的网站（先运行 `npm run build`），默认地址 http://localhost:4173 |
| `npm run new 标题` | 新建一篇文章 |

## AI 手册栏目

导航栏的「AI 手册」里是转载自 [nageoffer/ai-handbook](https://github.com/nageoffer/ai-handbook) 的 55 篇文章（RAG、Agent、面试题），按原仓库的目录分组排列。

- **只在这个栏目里出现**：不会出现在首页、归档、标签、分类和 RSS 里，但站内搜索能搜到。
- **按许可协议转载**：原文用 Apache 2.0 许可协议发布。每篇文章开头写明了出处、原文链接和转载时做的改动，`docs/handbook/LICENSE` 是许可协议全文，`docs/handbook/README.md` 记录了导入日期和原仓库的版本。这些都不要删。
- **图片**：文章里的图片放在原作者的图床上，没有下载到本仓库。以后原作者删了图片或者禁止外站引用，这些图片会显示不出来。
- **同步原作者的更新**：

  ```bash
  git clone --depth 1 https://github.com/nageoffer/ai-handbook.git ../ai-handbook
  node scripts/import-handbook.mjs ../ai-handbook
  ```

  重新导入会覆盖 `docs/handbook/` 里同名的文件，你在这些文件里的修改会丢失。想在这些文章上写自己的理解，建议另写一篇笔记放在 `docs/posts/` 里。
- **不想要这个栏目**：删掉 `docs/handbook/` 文件夹和 `docs/handbook.md`，再删掉 `blog.config.ts` 里 `nav` 中「AI 手册」那一行。

## 目录结构

```text
├─ blog.config.ts             博客设置，平时只需要改这个文件
├─ package.json               依赖和命令
├─ .github/workflows/
│  └─ deploy.yml              自动部署到 GitHub Pages
├─ scripts/
│  ├─ new-post.mjs            npm run new 用的新建文章脚本
│  └─ import-handbook.mjs     导入或更新「AI 手册」栏目的文章
└─ docs/                      网站内容
   ├─ posts/                  文章，一个 .md 文件一篇
   │  └─ assets/              文章里用到的图片
   ├─ handbook/               「AI 手册」栏目的转载文章、许可协议和说明
   ├─ handbook.md             「AI 手册」栏目页
   ├─ public/                 原样复制到网站根目录的文件（图片、网站图标）
   │  └─ img/                 横幅、头像、默认封面
   ├─ index.md                首页
   ├─ write.md                网页写作台的页面
   ├─ about.md                关于页，内容直接在这里改
   ├─ archives.md             归档页
   ├─ tags.md、tags/          标签页、每个标签的文章列表
   ├─ categories.md、categories/  分类页、每个分类的文章列表
   ├─ page/                   首页第 2 页起的分页
   └─ .vitepress/
      ├─ config.mts           VitePress 配置
      ├─ utils/               构建时用的代码：读取文章、搜索设置、生成 RSS
      └─ theme/               博客主题
         ├─ index.ts          主题入口
         ├─ components/       页面组件
         │  ├─ home/          首页（横幅、文章列表、分页）
         │  ├─ post/          文章页（文章头部、目录、评论等）
         │  ├─ pages/         归档、标签、分类、404 页面
         │  ├─ handbook/      「AI 手册」栏目页和手册文章页
         ├─ writer/            网页写作台（/write）：界面、编辑器、读写 GitHub 的代码
         │  ├─ aside/         右侧栏的各个卡片
         │  └─ effects/       音乐播放器、背景动画、点击特效
         ├─ composables/      组件共用的逻辑
         └─ styles/           样式，颜色和尺寸变量在 vars.css
```
