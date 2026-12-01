<script setup lang="ts">
/**
 * 统一的图标组件。<Icon name="calendar" /> 或 <Icon name="github" :size="20" />
 * 通用图标来自 lucide；品牌图标（github、bilibili 等）来自 Simple Icons。
 * 需要新图标时，在下面的 icons 表里加一行即可。
 */
import { computed, type Component } from 'vue'
import {
  Activity,
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  Copy,
  Copyright,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  Folder,
  FolderOpen,
  Hash,
  Heart,
  History,
  House,
  Info,
  Link,
  List,
  ListTree,
  Mail,
  Maximize2,
  Megaphone,
  Menu,
  MessageCircle,
  Minimize2,
  Moon,
  Music,
  Pin,
  Rss,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  Tag,
  Tags,
  Timer,
  User,
  Users,
  X
} from 'lucide-vue-next'
import { brandIcons } from './icons/brands'

const icons: Record<string, Component> = {
  activity: Activity,
  archive: Archive,
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  book: BookOpen,
  calendar: Calendar,
  'calendar-clock': CalendarClock,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  alert: CircleAlert,
  clock: Clock,
  copy: Copy,
  copyright: Copyright,
  external: ExternalLink,
  eye: Eye,
  file: FileText,
  flame: Flame,
  folder: Folder,
  'folder-open': FolderOpen,
  hash: Hash,
  heart: Heart,
  history: History,
  home: House,
  info: Info,
  link: Link,
  list: List,
  toc: ListTree,
  mail: Mail,
  maximize: Maximize2,
  megaphone: Megaphone,
  menu: Menu,
  comment: MessageCircle,
  minimize: Minimize2,
  moon: Moon,
  music: Music,
  pin: Pin,
  rss: Rss,
  search: Search,
  shuffle: Shuffle,
  sparkles: Sparkles,
  sun: Sun,
  tag: Tag,
  tags: Tags,
  timer: Timer,
  user: User,
  users: Users,
  x: X,
  close: X
}

const props = withDefaults(defineProps<{ name: string; size?: number | string; strokeWidth?: number }>(), {
  size: 16,
  strokeWidth: 2
})

const lucide = computed(() => icons[props.name])
const brand = computed(() => brandIcons[props.name])
</script>

<template>
  <component
    :is="lucide"
    v-if="lucide"
    class="blog-icon"
    :size="size"
    :stroke-width="strokeWidth"
    aria-hidden="true"
  />
  <svg
    v-else-if="brand"
    class="blog-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path :d="brand" />
  </svg>
  <component :is="icons.link" v-else class="blog-icon" :size="size" :stroke-width="strokeWidth" aria-hidden="true" />
</template>
