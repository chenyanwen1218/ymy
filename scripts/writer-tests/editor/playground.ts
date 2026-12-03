/*
 * 编辑器测试页的入口。浏览器测试（browser.test.ts）通过 window.__wr 读写编辑器的状态。
 * 上传是模拟的：600ms 后返回 /img/uploads/test-<序号>.png；文件名里有 fail 就失败。
 */
import { createApp, defineComponent, h, ref } from 'vue'
import BlockEditor from '../../../docs/.vitepress/theme/writer/editor/BlockEditor.vue'

const samples = import.meta.glob(['../../writer-fixtures/*.md', './samples/*.md'], { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>
const sampleNames = Object.keys(samples)
const stripFrontMatter = (text: string) => text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '')

const uploads: { name: string; size: number; at: number }[] = []
let seq = 0

declare global {
  interface Window {
    __wr: any
  }
}

const App = defineComponent({
  setup() {
    const params = new URLSearchParams(location.search)
    const pick = params.get('sample')
    const initialName = pick === 'empty' ? '' : sampleNames.find((n) => n.includes(pick ?? 'hello-world')) ?? sampleNames[0]
    const current = ref(initialName)
    const body = ref(initialName ? stripFrontMatter(samples[initialName]) : '')
    const updates = ref(0)
    const api = ref<{ focus(): void; getMarkdown(): string } | null>(null)
    const showOut = ref(params.has('out'))

    window.__wr = {
      get body() {
        return body.value
      },
      set body(v: string) {
        body.value = v
      },
      get updates() {
        return updates.value
      },
      uploads,
      api: () => api.value,
      samples: sampleNames,
      load(name: string) {
        current.value = name
        body.value = name ? stripFrontMatter(samples[name]) : ''
      },
    }

    const upload = (file: File) =>
      new Promise<{ src: string }>((resolve, reject) => {
        uploads.push({ name: file.name, size: file.size, at: Date.now() })
        setTimeout(() => {
          if (/fail/.test(file.name)) reject(new Error('模拟的上传失败'))
          else resolve({ src: `/img/uploads/test-${++seq}.png` })
        }, Number(params.get('uploadDelay') ?? 600))
      })

    // 文章里的 /img/... 在测试页里显示不出来，换成一张内置的小图
    const placeholderImage =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300"><rect width="100%" height="100%" fill="#fbe9f0"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-size="28" fill="#d4407c">示例图片</text></svg>',
      )
    const resolveImage = (src: string) => (/^(https?:|data:|blob:)/.test(src) ? src : placeholderImage)

    return () =>
      h('div', [
        h('div', { class: 'pg-bar' }, [
          h('span', '样本：'),
          h(
            'select',
            {
              value: current.value,
              onChange: (e: Event) => window.__wr.load((e.target as HTMLSelectElement).value),
            },
            [h('option', { value: '' }, '（空文档）'), ...sampleNames.map((n) => h('option', { value: n }, n.replace(/^.*\//, '')))],
          ),
          h('span', `更新 ${updates.value} 次`),
          h('button', { onClick: () => (showOut.value = !showOut.value) }, showOut.value ? '隐藏 Markdown' : '显示 Markdown'),
        ]),
        h(
          'div',
          { class: 'pg-page' },
          h(BlockEditor, {
            modelValue: body.value,
            'onUpdate:modelValue': (v: string) => {
              body.value = v
              updates.value++
            },
            postPath: `docs/posts/${(current.value || 'new').replace(/^.*\//, '')}`,
            resolveImage,
            uploadImage: params.has('noUpload') ? undefined : upload,
            onReady: (a: any) => (api.value = a),
          }),
        ),
        showOut.value ? h('pre', { class: 'pg-out' }, body.value) : null,
      ])
  },
})

createApp(App).mount('#app')
