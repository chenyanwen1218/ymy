/*
 * 站内搜索设置（VitePress 本地搜索，基于 MiniSearch）。
 *
 * 构建时在 Node 里建索引，浏览器里加载索引后搜索。
 * 注意：miniSearch.options 和 miniSearch.searchOptions 里的函数会被转成字符串送到浏览器，
 * 再用 new Function 还原，所以这些函数必须自包含：不能用外面的变量、函数或 import。
 * 以 _ 开头的选项（_render）只在 Node 里用，不会送到浏览器。
 *
 * 中文分词的做法：
 * - 建索引时：Intl.Segmenter 分出的词（只要 isWordLike 的），另外每个汉字、相邻两个汉字也各算一个词。
 * - 搜索时：同样用 Intl.Segmenter 把输入分成词，所有词都要出现（AND）。
 *   一两个字的词直接查；三个字以上的词拆成相邻两字查，这样不依赖分词结果完全一致；
 *   词典里没有、被切成单字的词，见下面 searchOptions.tokenize 的说明。
 * 分词器会根据上下文切分，同一个词在句子里和单独输入时切法可能不同（例如“这篇文章”和“文章”），
 * 索引里的“相邻两字”保证输入的词只要在原文里连续出现过就能找到。
 */
import type { DefaultTheme } from 'vitepress'

/** 这些页面只是列表，没有自己的内容，不进搜索索引 */
const LIST_LAYOUTS = new Set([
  'home',
  'archives',
  'tags',
  'categories',
  'moments',
  'album',
  'album-detail',
  'wishes',
  'notebooks',
  'notebook',
  'handbook',
  'writer'
])

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

export const searchOptions: DefaultTheme.LocalSearchOptions = {
  translations: {
    button: {
      buttonText: '搜索',
      buttonAriaLabel: '搜索文章'
    },
    modal: {
      displayDetails: '显示详细列表',
      resetButtonTitle: '清除查询条件',
      backButtonTitle: '关闭',
      noResultsText: '没有找到相关结果',
      footer: {
        selectText: '选择',
        selectKeyAriaLabel: '回车',
        navigateText: '切换',
        navigateUpKeyAriaLabel: '上箭头',
        navigateDownKeyAriaLabel: '下箭头',
        closeText: '关闭',
        closeKeyAriaLabel: 'Esc'
      }
    }
  },

  miniSearch: {
    options: {
      /** 建索引用的分词（构建时在 Node 里运行） */
      tokenize(text: string): string[] {
        const out: string[] = []
        const hanOnly = /^\p{Script=Han}+$/u
        const punct = /[\p{P}\p{S}]+/u
        let words: string[]
        try {
          const seg = new Intl.Segmenter('zh', { granularity: 'word' })
          words = Array.from(seg.segment(text), (s) => (s.isWordLike ? s.segment : ''))
        } catch {
          words = text.split(/[\s\p{P}\p{S}]+/u)
        }
        for (const w of words) {
          if (!w) continue
          // 一两个字的中文词和下面的“单字、相邻两字”重复，不再重复计数
          if (hanOnly.test(w) && w.length <= 2) continue
          for (const part of w.split(punct)) if (part) out.push(part)
        }
        for (const run of text.match(/\p{Script=Han}+/gu) ?? []) {
          const chars = Array.from(run)
          for (let i = 0; i < chars.length; i++) {
            out.push(chars[i])
            if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1])
          }
        }
        return out
      }
    },
    searchOptions: {
      /** 搜索框输入的分词（在浏览器里运行） */
      tokenize(text: string): string[] {
        const out: string[] = []
        let words: string[]
        try {
          const seg = new Intl.Segmenter('zh', { granularity: 'word' })
          // 空字符串表示这里原来是空格或标点
          words = Array.from(seg.segment(text), (s) => (s.isWordLike ? s.segment : ''))
        } catch {
          // 浏览器不支持 Intl.Segmenter 时按空白和标点切开，连续的汉字整段处理
          words = text.split(/[\s\p{P}\p{S}]+/u).flatMap((w) => [w, ''])
        }
        // 词典里没有的词会被切成一个个单字（例如“闭包”切成“闭”“包”）。
        // 正好两个单字连在一起时当成一个两字词查，更准；三个以上就逐字查，避免漏掉。
        let singles: string[] = []
        const flush = () => {
          if (singles.length === 2) out.push(singles.join(''))
          else out.push(...singles)
          singles = []
        }
        for (const w of words) {
          const parts = w.match(/\p{Script=Han}+|[^\p{Script=Han}\p{P}\p{S}\s]+/gu)
          if (!parts) flush()
          for (const part of parts ?? []) {
            const chars = Array.from(part)
            if (!/\p{Script=Han}/u.test(part)) {
              flush()
              out.push(part)
            } else if (chars.length === 1) {
              singles.push(part)
            } else {
              flush()
              if (chars.length === 2) out.push(part)
              else for (let i = 0; i + 1 < chars.length; i++) out.push(chars[i] + chars[i + 1])
            }
          }
        }
        flush()
        return Array.from(new Set(out))
      },
      /** 输入的每个词都要出现，结果更准 */
      combineWith: 'AND',
      /** 前缀匹配：输入 java 能搜到 JavaScript */
      prefix: true,
      /** 只对四个字母以上的英文词做模糊匹配（容错一个字母左右），中文不做 */
      fuzzy(term: string) {
        return /^[a-z]{4,}$/i.test(term) ? 0.2 : false
      },
      /** 小节标题最重要，其次是所在文章和上级标题，最后是正文 */
      boost: { title: 6, titles: 3, text: 1 }
    }
  },

  /**
   * 渲染要建索引的页面（只在 Node 里运行）。
   * - 列表页（首页、归档、标签、分类、即刻、相册、心愿清单及其分页和子页面）不进索引；
   *   front matter 写 search: false 的页面也不进。
   * - 文章的标题写在 front matter 里，正文没有一级标题。这里在最前面补一个一级标题，
   *   这样文章标题、简介、标签和第一个小标题之前的开头部分也能搜到，
   *   各个小节的搜索结果前面也会带上文章标题。
   */
  async _render(src, env, md) {
    const html = await md.render(src, env)
    const fm = env.frontmatter ?? {}
    if (fm.search === false || LIST_LAYOUTS.has(fm.layout)) return ''
    const title = fm.title ? String(fm.title).trim() : ''
    if (!title || /<h1[\s>]/i.test(html)) return html
    const info = [fm.description ? String(fm.description) : '', ...toList(fm.tags), ...toList(fm.categories ?? fm.category)]
      .filter(Boolean)
      .join(' ')
    // 锚点 #top 在页面上不存在，跳转后停在页面顶部；索引里的这一节至少要有一点文字，否则会被跳过
    return `<h1>${escapeHtml(title)} <a class="header-anchor" href="#top"></a></h1>\n<p>${escapeHtml(info || title)}</p>\n${html}`
  }
}
