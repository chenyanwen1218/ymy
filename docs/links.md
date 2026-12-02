---
layout: links
title: 友情链接
cover: /img/covers/cover-5.webp
---

## 申请友链

欢迎交换友链。请先在你的网站上加上本站，再通过邮件或在任意一篇文章下面留言，把你的网站信息发给我。

本站的信息：

```yaml
name: 我的学习博客
link: 你的博客地址 # 改成部署后的网址，例如 https://你的用户名.github.io/
avatar: 你的头像地址 # 例如 https://你的用户名.github.io/img/avatar.svg
descr: 记录学习路上的笔记和思考
```

::: tip 给博主的说明（改好后可以删掉这一段）
1. 把上面代码块里的「你的博客地址」「你的头像地址」改成真实地址，名称和简介也可以按自己的改。
2. 添加一个友链：打开 `blog.config.ts`，在 `friends` 里加一项，页面上就会多出一张卡片。

```ts
friends: [
  {
    name: '朋友的博客',
    link: 'https://example.com/',
    avatar: 'https://example.com/avatar.png',
    descr: '一句话介绍'
  }
]
```
:::
