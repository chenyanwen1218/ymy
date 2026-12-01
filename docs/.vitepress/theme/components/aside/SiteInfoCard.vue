<script setup lang="ts">
/*
 * 网站资讯：文章数、运行天数、总字数、访客数、访问量、最后更新。
 * 运行天数和不蒜子数字只在浏览器里有，挂载前统一显示「…」，保证和构建时渲染的一致。
 */
import { computed, onMounted, ref } from 'vue'
import WidgetTitle from './WidgetTitle.vue'
import { useBlogConfig, siteStats, formatCount } from '../../composables/useBlog'
import { useBusuanzi } from '../../composables/useBusuanzi'

const theme = useBlogConfig()
const { sitePv, siteUv, failed } = useBusuanzi()

const mounted = ref(false)
const runDays = ref<number | null>(null)
/** 建站日期写错时不显示「已运行时间」这一行 */
const sinceValid = computed(() => /^\d{4}-\d{1,2}-\d{1,2}/.test(String(theme.value.since ?? '')))

onMounted(() => {
  mounted.value = true
  if (!sinceValid.value) return
  const [y, m, d] = String(theme.value.since).split(/[-T ]/).map(Number)
  const start = new Date(y, m - 1, d)
  // 和页脚「本站已运行 N 天」的算法一致：建站当天算第 1 天
  if (!Number.isNaN(+start)) runDays.value = Math.max(1, Math.floor((Date.now() - +start) / 86400000) + 1)
})

const showVisits = computed(() => theme.value.busuanzi !== false && !(mounted.value && failed.value))

function groupDigits(n: number) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
function visitText(n: number | null) {
  return mounted.value && n !== null ? groupDigits(n) : null
}

const rows = computed(() => {
  const list: { label: string; value: string | null }[] = [{ label: '文章数目', value: String(siteStats.posts) }]
  if (sinceValid.value) list.push({ label: '已运行时间', value: runDays.value === null ? null : `${runDays.value} 天` })
  list.push({ label: '本站总字数', value: formatCount(siteStats.words) })
  if (showVisits.value) {
    list.push({ label: '本站访客数', value: visitText(siteUv.value) })
    list.push({ label: '本站总访问量', value: visitText(sitePv.value) })
  }
  if (siteStats.lastUpdated) list.push({ label: '最后更新时间', value: siteStats.lastUpdated })
  return list
})
</script>

<template>
  <section class="blog-card blog-widget">
    <WidgetTitle icon="activity" title="网站资讯" />
    <dl class="side-info">
      <div v-for="row in rows" :key="row.label" class="side-info__row">
        <dt>{{ row.label }}</dt>
        <dd>
          <template v-if="row.value !== null">{{ row.value }}</template>
          <template v-else><span aria-hidden="true">…</span><span class="sr-only">加载中</span></template>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.side-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
}
.side-info__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.side-info dt {
  flex: none;
  color: var(--blog-text-2);
}
.side-info dd {
  min-width: 0;
  margin: 0;
  color: var(--blog-text);
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
