<script setup lang="ts">
/* 正文下面的版权信息：作者、文章链接、许可协议 */
import { computed, onMounted, ref } from 'vue'
import { link, useBlogConfig } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = defineProps<{ post: PostData }>()
const theme = useBlogConfig()

/** 没配置站点网址时，等到了浏览器里再用当前域名拼完整地址（服务端先显示站内路径） */
const origin = ref('')
onMounted(() => {
  origin.value = location.origin
})

const url = computed(() => {
  const site = theme.value.siteUrl
  if (site) return site + props.post.url.replace(/^\//, '')
  return origin.value + link.post(props.post)
})
const license = computed(() => theme.value.copyright?.license ?? '')
const licenseLink = computed(() => theme.value.copyright?.link ?? '')
</script>

<template>
  <dl class="blog-post-copyright">
    <div class="blog-post-copyright__row">
      <dt>文章作者：</dt>
      <dd>{{ theme.author }}</dd>
    </div>
    <div class="blog-post-copyright__row">
      <dt>文章链接：</dt>
      <dd><a :href="url">{{ url }}</a></dd>
    </div>
    <div v-if="license" class="blog-post-copyright__row">
      <dt>版权声明：</dt>
      <!-- 写在一行里：避免窄屏连排时冒号后面多出空格 -->
      <dd>本文采用 <a v-if="licenseLink" :href="licenseLink" target="_blank" rel="license noopener noreferrer">{{ license }}</a><template v-else>{{ license }}</template> 许可协议，转载请注明出处</dd>
    </div>
  </dl>
</template>

<style scoped>
.blog-post-copyright {
  margin: 0;
  padding: 16px 20px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  font-size: 14px;
  line-height: 1.8;
  color: var(--blog-text-2);
}
.blog-post-copyright__row {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
}
.blog-post-copyright dt {
  font-weight: 600;
  color: var(--blog-text);
}
.blog-post-copyright dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}
.blog-post-copyright a {
  color: var(--blog-accent);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-accent) 35%, transparent);
  text-underline-offset: 3px;
}
.blog-post-copyright a:hover {
  color: var(--blog-accent-hover);
  text-decoration-color: currentColor;
}

/* 窄屏上标签和内容连在一起排，长链接直接接在后面换行，不留出一列空白 */
@media (max-width: 480px) {
  .blog-post-copyright {
    padding: 14px 16px;
  }
  .blog-post-copyright__row {
    display: block;
  }
  .blog-post-copyright dt,
  .blog-post-copyright dd {
    display: inline;
  }
}
</style>
