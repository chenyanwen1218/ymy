/* 代码块的语言列表和语法高亮（lowlight）。只注册常用的语言，减小写作台的体积 */
import { createLowlight } from 'lowlight'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import go from 'highlight.js/lib/languages/go'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import kotlin from 'highlight.js/lib/languages/kotlin'
import markdown from 'highlight.js/lib/languages/markdown'
import php from 'highlight.js/lib/languages/php'
import plaintext from 'highlight.js/lib/languages/plaintext'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import scss from 'highlight.js/lib/languages/scss'
import shell from 'highlight.js/lib/languages/shell'
import sql from 'highlight.js/lib/languages/sql'
import swift from 'highlight.js/lib/languages/swift'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

const base = createLowlight()
base.register({
  bash, c, cpp, csharp, css, diff, go, ini, java, javascript, json, kotlin, markdown, php,
  plaintext, python, rust, scss, shell, sql, swift, typescript, xml, yaml,
})
base.registerAlias({ xml: ['vue', 'svg'], plaintext: ['txt', 'text'], ini: ['toml'] })

/**
 * 交给 CodeBlockLowlight 的 lowlight。不认识的语言不做自动识别（大段代码自动识别很慢），按纯文本显示
 */
export const lowlight = {
  highlight: (language: string, code: string) => base.highlight(language, code),
  highlightAuto: (code: string) => base.highlight('plaintext', code),
  listLanguages: () => base.listLanguages(),
  registered: (language: string) => base.registered(language),
}

export interface CodeLanguage {
  /** 写进 Markdown 的名字 */
  id: string
  label: string
  /** 同一种语言的其他写法 */
  aliases?: string[]
}

export const CODE_LANGUAGES: CodeLanguage[] = [
  { id: '', label: '纯文本', aliases: ['txt', 'text', 'plaintext', 'plain'] },
  { id: 'js', label: 'JavaScript', aliases: ['javascript', 'jsx', 'mjs', 'cjs'] },
  { id: 'ts', label: 'TypeScript', aliases: ['typescript', 'tsx', 'mts', 'cts'] },
  { id: 'vue', label: 'Vue' },
  { id: 'html', label: 'HTML', aliases: ['xhtml'] },
  { id: 'css', label: 'CSS' },
  { id: 'scss', label: 'SCSS', aliases: ['sass'] },
  { id: 'json', label: 'JSON', aliases: ['json5', 'jsonc'] },
  { id: 'bash', label: 'Bash', aliases: ['sh', 'shell', 'zsh', 'console', 'shellsession'] },
  { id: 'python', label: 'Python', aliases: ['py'] },
  { id: 'java', label: 'Java' },
  { id: 'go', label: 'Go', aliases: ['golang'] },
  { id: 'rust', label: 'Rust', aliases: ['rs'] },
  { id: 'sql', label: 'SQL', aliases: ['mysql', 'postgresql', 'sqlite'] },
  { id: 'yaml', label: 'YAML', aliases: ['yml'] },
  { id: 'md', label: 'Markdown', aliases: ['markdown'] },
  { id: 'c', label: 'C', aliases: ['h'] },
  { id: 'cpp', label: 'C++', aliases: ['c++', 'cc', 'hpp', 'cxx'] },
  { id: 'csharp', label: 'C#', aliases: ['cs', 'c#'] },
  { id: 'php', label: 'PHP' },
  { id: 'kotlin', label: 'Kotlin', aliases: ['kt', 'kts'] },
  { id: 'swift', label: 'Swift' },
  { id: 'xml', label: 'XML', aliases: ['svg'] },
  { id: 'diff', label: 'Diff', aliases: ['patch'] },
  { id: 'ini', label: 'INI / TOML', aliases: ['toml'] },
]

/** 代码块顶部显示的语言名 */
export function languageLabel(language: string | null | undefined): string {
  const lang = (language ?? '').toLowerCase()
  const found = CODE_LANGUAGES.find((l) => l.id === lang || l.aliases?.includes(lang))
  return found ? found.label : language || '纯文本'
}

/** 下拉里哪一项是当前语言 */
export function languageId(language: string | null | undefined): string | null {
  const lang = (language ?? '').toLowerCase()
  const found = CODE_LANGUAGES.find((l) => l.id === lang || l.aliases?.includes(lang))
  return found ? found.id : null
}
