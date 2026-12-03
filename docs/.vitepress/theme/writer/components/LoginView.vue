<script setup lang="ts">
/* 登录页：粘贴 GitHub 访问令牌登录；在自己电脑上（localhost）还可以用本地测试仓库 */
import { computed, ref } from 'vue'
import {
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  LoaderCircle,
  PenLine,
  ShieldCheck
} from 'lucide-vue-next'
import type { WriterTarget } from '../types'

const props = defineProps<{
  siteTitle: string
  target: WriterTarget
  /** 正在登录：token 用令牌，local 用本地测试仓库 */
  busy: 'token' | 'local' | null
  /** 用令牌登录失败的原因 */
  error: string
  /** 打开本地测试仓库失败的原因 */
  localError: string
  allowLocal: boolean
}>()
const emit = defineEmits<{ login: [token: string]; local: [] }>()

const token = ref('')
const reveal = ref(false)
const inputError = ref('')
const shownError = computed(() => inputError.value || props.error)

function submit() {
  const value = token.value.trim()
  if (!value) {
    inputError.value = '请先粘贴令牌'
    return
  }
  inputError.value = ''
  emit('login', value)
}
</script>

<template>
  <div class="wr-login">
    <main class="wr-login__card">
      <div class="wr-login__mark" aria-hidden="true"><PenLine :size="20" /></div>
      <h1 class="wr-login__title">{{ siteTitle }} 写作台</h1>
      <p class="wr-login__lead">
        用 GitHub 访问令牌登录。写好的文章点「发布」，会和图片一起提交到
        <b>{{ target.owner }}/{{ target.repo }}</b> 仓库。
      </p>
      <p v-if="!target.repo" class="wr-login__error" role="alert">
        还没有设置要发布到哪个仓库：请在 blog.config.ts 的 writer 里填写 repo。
      </p>

      <form class="wr-login__form" novalidate @submit.prevent="submit">
        <label for="wr-token" class="wr-login__label">GitHub 访问令牌</label>
        <div class="wr-login__field" :class="{ 'is-invalid': !!shownError }">
          <KeyRound class="wr-login__field-icon" :size="16" aria-hidden="true" />
          <input
            id="wr-token"
            v-model="token"
            class="wr-login__input"
            :type="reveal ? 'text' : 'password'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="github_pat_ 开头的一串字符"
            :aria-invalid="!!shownError"
            :aria-describedby="shownError ? 'wr-token-error' : undefined"
            :disabled="busy !== null"
            @input="inputError = ''"
          />
          <button
            type="button"
            class="wr-login__reveal"
            :aria-label="reveal ? '隐藏令牌' : '显示令牌'"
            :title="reveal ? '隐藏令牌' : '显示令牌'"
            @click="reveal = !reveal"
          >
            <EyeOff v-if="reveal" :size="16" aria-hidden="true" />
            <Eye v-else :size="16" aria-hidden="true" />
          </button>
        </div>
        <p v-if="shownError" id="wr-token-error" class="wr-login__error" role="alert">{{ shownError }}</p>
        <button type="submit" class="wr-btn wr-btn--primary wr-login__submit" :disabled="busy !== null">
          <LoaderCircle v-if="busy === 'token'" class="wr-spin" :size="16" aria-hidden="true" />
          {{ busy === 'token' ? '正在检查…' : '登录' }}
        </button>
      </form>

      <details class="wr-login__guide">
        <summary>
          <ChevronRight class="wr-login__chevron" :size="16" aria-hidden="true" />
          怎么获取令牌
        </summary>
        <ol class="wr-login__steps">
          <li>打开 GitHub 并登录，点右上角的头像，选 <b>Settings</b>。</li>
          <li>左边栏拉到最下面，点 <b>Developer settings</b>。</li>
          <li>点 <b>Personal access tokens</b> → <b>Fine-grained tokens</b>，再点 <b>Generate new token</b>。</li>
          <li><b>Token name</b> 随便起一个，比如「博客写作台」；<b>Expiration</b>（有效期）可以选 90 天或更长。</li>
          <li>
            <b>Repository access</b> 选 <b>Only select repositories</b>，只选
            <b>{{ target.repo || '博客的仓库' }}</b> 这一个。
          </li>
          <li>在 <b>Repository permissions</b> 里找到 <b>Contents</b>，选 <b>Read and write</b>。</li>
          <li>点最下面的 <b>Generate token</b>，复制生成的令牌（github_pat_ 开头），粘贴到上面的输入框。</li>
        </ol>
        <a
          class="wr-login__direct"
          href="https://github.com/settings/personal-access-tokens/new"
          target="_blank"
          rel="noopener noreferrer"
        >
          直接打开创建令牌的页面
          <ExternalLink :size="14" aria-hidden="true" />
        </a>
      </details>

      <p class="wr-login__safety">
        <ShieldCheck class="wr-login__safety-icon" :size="16" aria-hidden="true" />
        <span>令牌只保存在这个浏览器里。它相当于仓库的钥匙，不要发给别人；在公用电脑上用完记得退出登录。</span>
      </p>

      <template v-if="allowLocal">
        <div class="wr-login__or"><span>或者</span></div>
        <button
          type="button"
          class="wr-btn wr-btn--secondary wr-login__local"
          :disabled="busy !== null"
          @click="emit('local')"
        >
          <LoaderCircle v-if="busy === 'local'" class="wr-spin" :size="16" aria-hidden="true" />
          <HardDrive v-else :size="16" aria-hidden="true" />
          {{ busy === 'local' ? '正在打开…' : '用本地测试仓库' }}
        </button>
        <p class="wr-login__hint">不需要令牌。文章存在这个浏览器里，不会提交到 GitHub。只有在自己电脑上打开时才有这个按钮。</p>
        <p v-if="localError" class="wr-login__error" role="alert">{{ localError }}</p>
      </template>
    </main>
  </div>
</template>

