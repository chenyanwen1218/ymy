# AI 手册（转载）

这个文件夹里的文章转载自 [nageoffer/ai-handbook](https://github.com/nageoffer/ai-handbook)，原作者是 nageoffer/ai-handbook 的贡献者。
原文按 [Apache License 2.0](./LICENSE) 发布，许可协议全文见同一文件夹里的 LICENSE 文件。

- 导入日期：2026-12-01
- 导入时原仓库的提交：03ad9c7d90b68e0b744b8f4c108f9c8747407aba
- 共 55 篇

## 转载时做的改动

每篇文章开头的 front matter 里，`source.changes` 列出了这篇文章具体改了什么，网页上每篇文章的开头也会显示。
所有文章都做了这件事：添加了文章开头的信息（标题、所属分组、出处）。部分文章还去掉了正文开头和标题重复的一级标题，
或者把代码块以外会被当成网页标签的文字改成了普通文字。正文内容没有改写。

## 同步原作者的更新

```bash
git clone --depth 1 https://github.com/nageoffer/ai-handbook.git ../ai-handbook
node scripts/import-handbook.mjs ../ai-handbook
```

重新导入会覆盖这里同名的文件。原仓库删掉的文章不会自动删除，脚本会列出来。
