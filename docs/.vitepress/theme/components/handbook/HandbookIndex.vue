<script setup lang="ts">
/* 「AI 手册」栏目页：出处说明 + 按分组、章节列出全部文章 */
import Icon from '../Icon.vue'
import { formatCount, link } from '../../composables/useBlog'
import { handbookParts, handbookStats, handbookItems, licenseUrl } from '../../composables/useHandbook'

const source = handbookItems[0]?.source
const repoUrl = source ? `https://github.com/${source.name}` : ''
</script>

<template>
  <div class="hb-index">
    <section class="blog-card hb-intro" aria-labelledby="hb-intro-title">
      <h2 id="hb-intro-title" class="hb-intro__title">
        <Icon name="book" :size="18" />
        <span>AI 手册</span>
        <span class="hb-intro__count">{{ handbookStats.count }} 篇 · 约 {{ formatCount(handbookStats.words) }} 字</span>
      </h2>
      <p class="hb-intro__text">
        从大模型基础、RAG 到 Agent，按顺序读下来是一套完整的学习路线，最后附了面试题库。目录和原仓库保持一致。
      </p>
      <p v-if="source" class="hb-intro__source">
        <Icon name="info" :size="15" />
        <span>
          本栏目的文章转载自
          <a :href="repoUrl" target="_blank" rel="noopener">{{ source.name }}</a>，按
          <a :href="licenseUrl(source.license) || repoUrl" target="_blank" rel="license noopener">{{ source.license }}</a>
          许可协议转载。每篇文章开头都写明了原文地址和转载时做的改动。
        </span>
      </p>
    </section>

    <p v-if="!handbookParts.length" class="blog-card hb-empty">
      还没有导入文章。运行 <code>node scripts/import-handbook.mjs ../ai-handbook</code> 导入，详见 README。
    </p>

    <section
      v-for="(part, pi) in handbookParts"
      :key="part.name"
      class="blog-card hb-part"
      :aria-labelledby="`hb-part-${pi}`"
    >
      <h2 :id="`hb-part-${pi}`" class="hb-part__title">
        <span>{{ part.name }}</span>
        <span class="hb-part__count">{{ part.count }} 篇</span>
      </h2>

      <div v-for="chapter in part.chapters" :key="chapter.name || part.name" class="hb-chapter">
        <h3 v-if="chapter.name" class="hb-chapter__title">{{ chapter.name }}</h3>
        <ol class="hb-list">
          <li v-for="item in chapter.items" :key="item.url">
            <a class="hb-row" :href="link.url(item.url)">
              <span class="hb-row__title">{{ item.title }}</span>
              <span class="hb-row__meta">{{ formatCount(item.words) }} 字 · 约 {{ item.readingTime }} 分钟</span>
            </a>
          </li>
        </ol>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hb-index {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
  min-width: 0;
}

.hb-intro {
  padding: 24px 28px;
}
.hb-intro__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font-family: var(--blog-font-display);
  font-size: 22px;
  font-weight: 400;
  letter-spacing: 0.04em;
  line-height: 1.4;
  color: var(--blog-text);
}
.hb-intro__title .blog-icon {
  color: var(--blog-accent);
}
.hb-intro__count {
  font-size: 14px;
  font-weight: 400;
  color: var(--blog-text-3);
}
.hb-intro__text {
  font-size: 15px;
  line-height: 1.8;
  color: var(--blog-text-2);
}
.hb-intro__source {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  font-size: 14px;
  line-height: 1.75;
  color: var(--blog-text-2);
}
.hb-intro__source .blog-icon {
  margin-top: 4px;
  color: var(--blog-accent);
}
.hb-intro__source a,
.hb-empty code {
  color: var(--blog-accent);
}
.hb-intro__source a {
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-accent) 35%, transparent);
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}
.hb-intro__source a:hover {
  color: var(--blog-accent-hover);
  text-decoration-color: currentColor;
}
.hb-empty {
  padding: 24px 28px;
  color: var(--blog-text-2);
}

.hb-part {
  padding: 22px 28px 14px;
}
.hb-part__title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 6px;
  font-family: var(--blog-font-display);
  font-size: 21px;
  font-weight: 400;
  letter-spacing: 0.04em;
  line-height: 1.4;
  color: var(--blog-text);
}
.hb-part__count {
  font-size: 13px;
  font-weight: 400;
  color: var(--blog-text-3);
}
.hb-chapter + .hb-chapter {
  margin-top: 6px;
}
.hb-chapter__title {
  margin: 14px 0 4px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--blog-accent);
}

.hb-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  min-height: 44px;
  padding: 10px 10px;
  margin: 0 -10px;
  border-radius: var(--blog-radius-sm);
  transition: background 0.2s;
}
.hb-list > li + li .hb-row {
  border-top: 1px solid var(--blog-border);
  border-radius: 0 0 var(--blog-radius-sm) var(--blog-radius-sm);
}
.hb-row:hover {
  background: var(--blog-accent-softer);
}
.hb-row__title {
  min-width: 0;
  font-size: 15px;
  line-height: 1.6;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.hb-row:hover .hb-row__title {
  color: var(--blog-accent);
}
.hb-row__meta {
  flex: none;
  font-size: 13px;
  color: var(--blog-text-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .hb-intro,
  .hb-part,
  .hb-empty {
    padding-left: 18px;
    padding-right: 18px;
  }
  .hb-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
}
</style>
