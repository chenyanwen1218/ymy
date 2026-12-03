<script setup lang="ts">
/* 右上角的头像和名字，点开有「退出登录」；本地测试仓库还有「清空本地测试仓库」 */
import { computed, ref } from 'vue'
import { ChevronDown, LogOut, RotateCcw } from 'lucide-vue-next'
import DropdownMenu from './DropdownMenu.vue'
import type { MenuItem } from './DropdownMenu.vue'
import BaseDialog from './BaseDialog.vue'
import { useSession } from '../composables/useSession'
import { errorText } from '../composables/utils'

/** compact：只显示头像（手机、编辑页） */
defineProps<{ compact?: boolean }>()

const session = useSession()
const { viewer, target, backend } = session
const name = computed(() => viewer.name || viewer.login || '我')
const initial = computed(() => Array.from(name.value.trim())[0]?.toUpperCase() ?? '?')
const avatarFailed = ref(false)
const where = computed(() =>
  backend.mode === 'mock' ? '本地测试仓库，数据只在这个浏览器里' : `${target.owner}/${target.repo} · ${target.branch} 分支`
)

const items: MenuItem[] = [
  ...(session.resetMock ? [{ key: 'reset', label: '清空本地测试仓库', icon: RotateCcw }] : []),
  { key: 'logout', label: '退出登录', icon: LogOut }
]

const confirming = ref(false)
const resetting = ref(false)
const resetError = ref('')

function onSelect(key: string) {
  if (key === 'logout') session.logout()
  else if (key === 'reset') {
    resetError.value = ''
    confirming.value = true
  }
}

async function confirmReset() {
  if (!session.resetMock) return
  resetting.value = true
  resetError.value = ''
  try {
    // 成功后整个页面会重新连接，这个组件也会被换掉
    await session.resetMock()
  } catch (err) {
    resetError.value = errorText(err)
    resetting.value = false
  }
}
</script>

<template>
  <!-- 一个根元素：外面传进来的 class（例如顶栏里的间距）加在这里 -->
  <span class="wr-user-wrap">
  <DropdownMenu :items="items" label="账号" @select="onSelect">
    <template #trigger="{ toggle, triggerAttrs }">
      <button
        type="button"
        class="wr-user"
        :class="{ 'is-compact': compact }"
        v-bind="triggerAttrs"
        :aria-label="`账号：${name}`"
        :title="name"
        @click="toggle"
      >
        <img
          v-if="viewer.avatarUrl && !avatarFailed"
          class="wr-user__avatar"
          :src="viewer.avatarUrl"
          alt=""
          width="28"
          height="28"
          @error="avatarFailed = true"
        />
        <span v-else class="wr-user__avatar is-initial" aria-hidden="true">{{ initial }}</span>
        <span class="wr-user__name">{{ name }}</span>
        <ChevronDown class="wr-user__chevron" :size="14" aria-hidden="true" />
      </button>
    </template>
    <template #header>
      <div class="wr-user-card">
        <div class="wr-user-card__name">{{ name }}</div>
        <div v-if="viewer.login && viewer.login !== name" class="wr-user-card__login">@{{ viewer.login }}</div>
        <div class="wr-user-card__where">{{ where }}</div>
      </div>
    </template>
  </DropdownMenu>

  <BaseDialog v-if="confirming" title="清空本地测试仓库？" :busy="resetting" @close="confirming = false">
    <p class="wr-user-reset__text">
      本地测试仓库会换回博客现有的文章，在这里发布、删除过的都会还原。这个浏览器里没发布的稿子也会一起清掉。博客的文件和网站都不受影响。
    </p>
    <p v-if="resetError" class="wr-user-reset__error" role="alert">{{ resetError }}</p>
    <template #footer>
      <button type="button" class="wr-btn wr-btn--secondary" :disabled="resetting" @click="confirming = false">取消</button>
      <button type="button" class="wr-btn wr-btn--danger" :disabled="resetting" @click="confirmReset">
        {{ resetting ? '正在清空…' : '清空' }}
      </button>
    </template>
  </BaseDialog>
  </span>
</template>

