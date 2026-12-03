<script setup lang="ts">
/*
 * 发布前的确认框：列出标题、网址、要上传几张图片、提交到哪个分支。
 * 发布失败也显示在这里：被别处改过（conflict）时可以先看看那边的版本，或者用自己的版本覆盖；其他错误可以重试。
 */
import { computed } from 'vue'
import { CircleAlert, LoaderCircle, TriangleAlert } from 'lucide-vue-next'
import type { WriterTarget } from '../types'
import { postUrl } from '../lib/paths'
import BaseDialog from './BaseDialog.vue'

export interface PublishProblem {
  /** conflict：被别处改过或者删掉了（可以用自己的版本覆盖）；error：其他错误 */
  kind: 'conflict' | 'error'
  message: string
  /** conflict 时：那边把这篇文章删掉了 */
  deleted?: boolean
  /** error 时：再试一次可能就好了（网络、请求太多、GitHub 暂时出错）。false 表示要先改点什么 */
  retryable?: boolean
}

const props = defineProps<{
  title: string
  slug: string
  isNew: boolean
  imageCount: number
  target: WriterTarget
  mock: boolean
  isDraft: boolean
  /** 还不能发布的原因（例如没有标题） */
  blockers: string[]
  publishing: boolean
  problem: PublishProblem | null
  /** 冲突时「看看网站上的版本」的地址和文字 */
  remoteUrl: string
  remoteLabel: string
}>()
const emit = defineEmits<{ confirm: []; override: []; close: [] }>()

const verb = computed(() => (props.isNew ? '发布' : '更新'))
const url = computed(() => postUrl(props.target.siteUrl, props.slug))
</script>

<template>
  <BaseDialog :title="`${verb}文章`" :width="500" :busy="publishing" @close="emit('close')">
    <div v-if="problem?.kind === 'conflict'" class="wr-pub__alert" role="alert">
      <TriangleAlert class="wr-pub__alert-icon" :size="18" aria-hidden="true" />
      <div>
        <p class="wr-pub__alert-title">{{ problem.message }}</p>
        <p v-if="problem.deleted" class="wr-pub__alert-text">要保留这篇文章的话，可以按你的稿子重新发布。</p>
        <p v-else class="wr-pub__alert-text">可以先看看那边改了什么。用你的版本覆盖的话，那边的修改会被替换掉。</p>
      </div>
    </div>
    <div v-else-if="problem" class="wr-pub__alert" role="alert">
      <CircleAlert class="wr-pub__alert-icon" :size="18" aria-hidden="true" />
      <p class="wr-pub__alert-title">{{ problem.message }}</p>
    </div>

    <dl class="wr-pub__list">
      <div class="wr-pub__item">
        <dt>文章标题</dt>
        <dd :class="{ 'is-missing': !title.trim() }">{{ title.trim() || '还没有标题' }}</dd>
      </div>
      <div class="wr-pub__item">
        <dt>网址</dt>
        <dd class="is-url">{{ url }}</dd>
      </div>
      <div class="wr-pub__item">
        <dt>图片</dt>
        <dd>{{ imageCount ? `这次会上传 ${imageCount} 张图片` : '没有要上传的图片' }}</dd>
      </div>
      <div class="wr-pub__item">
        <dt>提交到</dt>
        <dd v-if="mock">本地测试仓库（不会提交到 GitHub）</dd>
        <dd v-else>
          {{ target.owner }}/{{ target.repo }} 的 <b>{{ target.branch }}</b> 分支
          <span class="wr-pub__note">{{
            target.deploys ? '提交后网站一两分钟内会更新' : '试用中，不会更新网站'
          }}</span>
        </dd>
      </div>
    </dl>

    <p v-if="isDraft" class="wr-pub__draft">这篇是草稿：发布后不会出现在网站上。</p>
    <ul v-if="blockers.length" class="wr-pub__blockers" role="alert">
      <li v-for="b in blockers" :key="b">{{ b }}</li>
    </ul>

    <template #footer>
      <template v-if="problem?.kind === 'conflict'">
        <button v-if="problem.deleted" type="button" class="wr-btn wr-btn--secondary" :disabled="publishing" @click="emit('close')">
          取消
        </button>
        <a v-else class="wr-btn wr-btn--secondary" :href="remoteUrl" target="_blank" rel="noopener noreferrer">{{ remoteLabel }}</a>
        <button type="button" class="wr-btn wr-btn--primary" :disabled="publishing" data-autofocus @click="emit('override')">
          <LoaderCircle v-if="publishing" class="wr-spin" :size="16" aria-hidden="true" />
          {{ publishing ? '发布中…' : problem.deleted ? '用我的版本重新发布' : '用我的版本覆盖' }}
        </button>
      </template>
      <!-- 重试也没用的错误（令牌不对、网址被占了等）：先关掉，改好了再发布 -->
      <button
        v-else-if="problem && !problem.retryable"
        type="button"
        class="wr-btn wr-btn--secondary"
        data-autofocus
        @click="emit('close')"
      >
        关闭
      </button>
      <template v-else>
        <button type="button" class="wr-btn wr-btn--secondary" :disabled="publishing" @click="emit('close')">取消</button>
        <button
          type="button"
          class="wr-btn wr-btn--primary"
          :disabled="publishing || blockers.length > 0"
          data-autofocus
          @click="emit('confirm')"
        >
          <LoaderCircle v-if="publishing" class="wr-spin" :size="16" aria-hidden="true" />
          {{ publishing ? '发布中…' : problem ? '重试' : verb }}
        </button>
      </template>
    </template>
  </BaseDialog>
</template>

