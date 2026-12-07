<script setup lang="ts">
/*
 * 手写笔记首页 /notebooks：所有笔记本像书一样立在书架上，最近更新的在前。
 * 博主模式下多一个「新建笔记本」（owner/NotebooksIndexOwner.vue，只在博主的浏览器里才下载），
 * 封面下面标出这台设备上还有几页没发布；刚建好、刚删掉的笔记本在网站更新之前先按这个标签页里记下的样子显示。
 */
import { computed, defineAsyncComponent } from 'vue'
import CardHead from '../pages/CardHead.vue'
import Icon from '../Icon.vue'
import NotebookCover from './NotebookCover.vue'
import { data } from './notebooks.data'
import { sortNotebooks, summarize } from './notebook'
import { deletedNotebooks, draftPages, sessionNotebooks } from './store'
import { useOwner } from '../../composables/useOwner'

const NotebooksIndexOwner = defineAsyncComponent(() => import('./owner/NotebooksIndexOwner.vue'))

const owner = useOwner()
const built = new Set(data.notebooks.map((n) => n.slug))

const notebooks = computed(() => {
  if (!owner.isOwner.value) return data.notebooks
  const map = new Map(data.notebooks.map((n) => [n.slug, n]))
  for (const [slug, nb] of sessionNotebooks) map.set(slug, summarize(nb))
  for (const slug of deletedNotebooks) map.delete(slug)
  return sortNotebooks([...map.values()])
})

/** 每本有几页还没发布（只有博主的浏览器里有草稿） */
const draftCount = computed(() => {
  const counts = new Map<string, number>()
  for (const d of draftPages.values()) counts.set(d.slug, (counts.get(d.slug) ?? 0) + 1)
  return counts
})
</script>

<template>
  <section class="blog-card nb-index">
    <CardHead icon="notebook-pen" title="手写笔记" :meta="`${notebooks.length} 本`" />

    <NotebooksIndexOwner v-if="owner.isOwner.value" :taken="notebooks.map((n) => n.slug)" />

    <ul v-if="notebooks.length" class="nb-shelf">
      <li v-for="n in notebooks" :key="n.slug" class="nb-shelf__item">
        <NotebookCover :notebook="n" :pending="!built.has(n.slug)" :drafts="owner.isOwner.value ? draftCount.get(n.slug) : 0" />
      </li>
    </ul>

    <div v-else class="nb-empty">
      <span class="nb-empty__book" aria-hidden="true">
        <span class="nb-empty__cover" />
        <span class="nb-empty__pen">
          <Icon name="pencil" :size="26" />
        </span>
      </span>
      <p class="nb-empty__title">还没有笔记本</p>
      <p v-if="owner.isOwner.value" class="nb-empty__text">点上面的「新建笔记本」，在 iPad 上写下第一页吧。</p>
      <p v-else class="nb-empty__text">博主的第一本手写笔记还在路上，过些日子再来看看吧。</p>
    </div>
  </section>
</template>

<style scoped>
.nb-index {
  padding: 28px 32px 36px;
}

/* 书架：一排排立着的笔记本，每排下面一块木板 */
.nb-shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 34px 28px;
}
.nb-shelf__item {
  position: relative;
  padding-bottom: 6px;
}
.nb-shelf__item::after {
  content: '';
  position: absolute;
  left: -14px;
  right: -14px;
  bottom: -14px;
  height: 8px;
  border-radius: 3px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--blog-accent) 16%, var(--blog-card-alt)), color-mix(in srgb, var(--blog-accent) 8%, var(--blog-card-alt)));
  box-shadow: 0 3px 6px var(--blog-shadow-color);
  pointer-events: none;
}

/* 空的时候：一本合着的笔记本，上面放着一支笔 */
.nb-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 0 12px;
  text-align: center;
}
.nb-empty__book {
  position: relative;
  width: 112px;
  height: 148px;
  margin-bottom: 20px;
  transform: rotate(-4deg);
}
.nb-empty__cover {
  position: absolute;
  inset: 0;
  border-radius: 4px 12px 12px 4px;
  background:
    linear-gradient(90deg, color-mix(in srgb, var(--blog-accent) 55%, #3b1830) 0 13px, transparent 13px),
    radial-gradient(circle, rgba(255, 255, 255, 0.6) 0 2.4px, transparent 2.8px) 0 0 / 16px 16px,
    color-mix(in srgb, var(--blog-accent) 34%, #fff3f7);
  box-shadow: 4px 4px 0 -1px var(--blog-card), 4px 4px 0 0 var(--blog-border-strong), var(--blog-shadow);
}
.nb-empty__pen {
  position: absolute;
  right: -18px;
  bottom: -6px;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--blog-card);
  color: var(--blog-accent);
  box-shadow: var(--blog-shadow);
  transform: rotate(4deg);
}
.nb-empty__title {
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 19px;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.nb-empty__text {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--blog-text-3);
}

@media (max-width: 640px) {
  .nb-index {
    padding: 22px 16px 30px;
  }
  .nb-shelf {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 30px 22px;
  }
  .nb-shelf__item::after {
    left: -11px;
    right: -11px;
  }
}
</style>
