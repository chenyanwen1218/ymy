---
title: 你好，博客！写作说明
date: 2026-11-30 10:00:00
updated: 2026-11-30 12:00:00
tags: [博客, 使用说明]
categories: [随笔]
sticky: 1
---

欢迎来到我的博客！这篇文章介绍怎么写新文章，也顺便展示博客支持的各种 Markdown 写法。

<!-- more -->

## 新建一篇文章

在 `docs/posts/` 文件夹里新建一个 `.md` 文件，文件名就是文章的网址，比如 `my-first-note.md` 对应 `/posts/my-first-note`。也可以在终端运行：

```bash
npm run new 我的第一篇笔记
```

文件开头用两行 `---` 包住文章的信息（叫 front matter）：

```yaml
---
title: 文章标题
date: 2026-11-30 10:00:00   # 发布时间，决定排序
updated: 2026-12-01 09:00:00 # 更新时间，可不写
tags: [Vue, 前端]            # 标签，可以写多个
categories: [学习笔记]        # 分类
cover: /img/my-cover.jpg     # 封面，不写就用默认封面
description: 一句话简介       # 首页卡片上显示的摘要，不写就截取正文开头
sticky: 1                    # 置顶，数字越大越靠前
draft: true                  # 草稿，发布时不会出现
comments: false              # 关闭这篇文章的评论
---
```

正文里写一行 `<!-- more -->`，首页摘要就截到这里为止。

## 代码块

代码块会自动高亮，右上角有复制按钮。还可以高亮某几行：

```ts{2}
function greet(name: string) {
  return `你好，${name}！`
}
```

## 数学公式

行内公式：$E = mc^2$，以及勾股定理 $a^2 + b^2 = c^2$。

独立公式：

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

## 提示块

::: tip 小提示
写完记得在本地运行 `npm run dev` 预览一下。
:::

::: danger 注意
不要把密码、密钥之类的信息写进文章里，仓库是公开的。
:::

::: details 点击展开
折叠起来的内容。
:::

## 图片

图片有两种放法：放在文章旁边，用相对路径引用（比如 `./assets/my-image.png`）；或者放在 `docs/public/` 里，用 `/` 开头的路径引用（比如下面这张 `/img/covers/cover-1.webp`）。点击图片可以放大查看：

![默认封面示例](/img/covers/cover-1.webp)

## 表格

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地预览，改动实时刷新 |
| `npm run build` | 生成网站文件 |
| `npm run new 标题` | 新建文章 |

> 引用：学而不思则罔，思而不学则殆。
