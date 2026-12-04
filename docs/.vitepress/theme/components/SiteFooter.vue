<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useBlogConfig, link } from '../composables/useBlog'

const theme = useBlogConfig()

const sinceYear = computed(() => Number(theme.value.since?.slice(0, 4)) || null)
const currentYear = ref<number | null>(null)
const runDays = ref<number | null>(null)

onMounted(() => {
  const now = new Date()
  currentYear.value = now.getFullYear()
  const start = new Date(`${theme.value.since}T00:00:00`)
  if (!Number.isNaN(+start)) runDays.value = Math.max(1, Math.floor((+now - +start) / 86400000) + 1)
})

const years = computed(() => {
  const from = sinceYear.value
  const to = currentYear.value
  if (!from) return to ? String(to) : ''
  return to && to > from ? `${from} - ${to}` : String(from)
})
</script>

<template>
  <footer class="blog-footer blog-banner" :class="{ 'is-light': theme.bannerTone === 'light' }">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="link.asset(theme.banner)" :style="theme.bannerPosition ? { objectPosition: theme.bannerPosition } : undefined" alt="" loading="lazy" decoding="async" />
    <div class="blog-banner__inner blog-footer__inner">
      <p>©{{ years }} By {{ theme.author }}</p>
      <p v-if="runDays">本站已运行 {{ runDays }} 天</p>
      <p>
        使用 <a href="https://vitepress.dev/zh/" target="_blank" rel="noopener">VitePress</a> 搭建
        <span aria-hidden="true">·</span>
        <a :href="link.url('/feed.xml')">RSS 订阅</a>
      </p>
      <!-- Live2D 的素材协议要求使用官方示例角色的网站写上这段话，看板娘开着就要显示 -->
      <p v-if="theme.live2d?.enable" class="blog-footer__note">
        看板娘桃濑日和：本作品的角色在运用株式会社Live2D的著作物素材样本时依据了株式会社Live2D规定的协议。本作品完全根据制作者的自我裁量制作而成。
      </p>
    </div>
  </footer>
</template>

<style>
.blog-footer {
  padding: 36px 0 40px;
}
.blog-footer__inner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--blog-on-image-2);
}
.blog-footer__inner a {
  color: var(--blog-on-image);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-on-image) 40%, transparent);
  text-underline-offset: 3px;
}
.blog-footer__note {
  max-width: 42em;
  margin: 6px auto 0;
  padding: 0 16px;
  font-size: 12px;
  line-height: 1.6;
}
/* 手机上两边多留一些：右下角的悬浮按钮和左下角的音乐播放器会盖在页脚上，这段字比较长，会伸到它们下面 */
@media (max-width: 640px) {
  .blog-footer__note {
    padding-inline: 48px;
  }
}
/* 手机上看板娘在屏幕底部露出头和肩膀（高 74px）：页脚下面多留出这么高，滚到最底下时页脚的字不被她挡住 */
@media (max-width: 900px) {
  html:has(.blog-l2d.is-shown) .blog-footer {
    padding-bottom: 100px;
  }
}
.blog-footer__inner a:hover {
  text-decoration-color: currentColor;
}

/* 页脚背景是亮的横幅图：铺一层底色，字用页面的文字颜色；深色模式下压暗图片、铺深色 */
.blog-footer.is-light {
  --blog-on-image: var(--blog-text);
  --blog-on-image-2: var(--blog-text-2);
  --blog-image-fallback: var(--blog-bg);
}
html .blog-footer.is-light::after {
  background: linear-gradient(
    180deg,
    var(--blog-bg) 0%,
    color-mix(in srgb, var(--blog-bg) 76%, transparent) 45%,
    color-mix(in srgb, var(--blog-bg) 66%, transparent) 100%
  );
}
.dark .blog-footer.is-light .blog-banner__img {
  filter: brightness(0.6);
}
</style>
