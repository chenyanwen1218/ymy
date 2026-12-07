<script setup lang="ts">
/**
 * 统一的图标组件。<Icon name="calendar" /> 或 <Icon name="github" :size="20" />
 * 通用图标来自 lucide；品牌图标（github、bilibili 等）来自 Simple Icons。
 * 需要新图标时，在下面的 icons 表里加一行即可。
 */
import { computed, type Component } from 'vue'
// 按单个文件引入图标，不引入整个图标库：VitePress 会把博客主题引用过的包里所有用到的文件都打进首页的代码，
// 引入整个图标库的话，写作台用的图标也会被算进首页
import Activity from 'lucide-vue-next/dist/esm/icons/activity.js'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import ArrowLeft from 'lucide-vue-next/dist/esm/icons/arrow-left.js'
import ArrowRight from 'lucide-vue-next/dist/esm/icons/arrow-right.js'
import ArrowUp from 'lucide-vue-next/dist/esm/icons/arrow-up.js'
import BookOpen from 'lucide-vue-next/dist/esm/icons/book-open.js'
import Calendar from 'lucide-vue-next/dist/esm/icons/calendar.js'
import CalendarClock from 'lucide-vue-next/dist/esm/icons/calendar-clock.js'
import Camera from 'lucide-vue-next/dist/esm/icons/camera.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Circle from 'lucide-vue-next/dist/esm/icons/circle.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import Coffee from 'lucide-vue-next/dist/esm/icons/coffee.js'
import Ellipsis from 'lucide-vue-next/dist/esm/icons/ellipsis.js'
import EyeOff from 'lucide-vue-next/dist/esm/icons/eye-off.js'
import Feather from 'lucide-vue-next/dist/esm/icons/feather.js'
import Gift from 'lucide-vue-next/dist/esm/icons/gift.js'
import ImagePlus from 'lucide-vue-next/dist/esm/icons/image-plus.js'
import Images from 'lucide-vue-next/dist/esm/icons/images.js'
import ListChecks from 'lucide-vue-next/dist/esm/icons/list-checks.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import MapPin from 'lucide-vue-next/dist/esm/icons/map-pin.js'
import MessageSquareHeart from 'lucide-vue-next/dist/esm/icons/message-square-heart.js'
import NotebookPen from 'lucide-vue-next/dist/esm/icons/notebook-pen.js'
import PartyPopper from 'lucide-vue-next/dist/esm/icons/party-popper.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Plane from 'lucide-vue-next/dist/esm/icons/plane.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Send from 'lucide-vue-next/dist/esm/icons/send.js'
import ShoppingBag from 'lucide-vue-next/dist/esm/icons/shopping-bag.js'
import Smile from 'lucide-vue-next/dist/esm/icons/smile.js'
import Star from 'lucide-vue-next/dist/esm/icons/star.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import CircleAlert from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import Copyright from 'lucide-vue-next/dist/esm/icons/copyright.js'
import ExternalLink from 'lucide-vue-next/dist/esm/icons/external-link.js'
import Eye from 'lucide-vue-next/dist/esm/icons/eye.js'
import FileText from 'lucide-vue-next/dist/esm/icons/file-text.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import Folder from 'lucide-vue-next/dist/esm/icons/folder.js'
import FolderOpen from 'lucide-vue-next/dist/esm/icons/folder-open.js'
import Hash from 'lucide-vue-next/dist/esm/icons/hash.js'
import Heart from 'lucide-vue-next/dist/esm/icons/heart.js'
import History from 'lucide-vue-next/dist/esm/icons/history.js'
import House from 'lucide-vue-next/dist/esm/icons/house.js'
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import Link from 'lucide-vue-next/dist/esm/icons/link.js'
import List from 'lucide-vue-next/dist/esm/icons/list.js'
import ListTree from 'lucide-vue-next/dist/esm/icons/list-tree.js'
import Mail from 'lucide-vue-next/dist/esm/icons/mail.js'
import Maximize2 from 'lucide-vue-next/dist/esm/icons/maximize-2.js'
import Megaphone from 'lucide-vue-next/dist/esm/icons/megaphone.js'
import Menu from 'lucide-vue-next/dist/esm/icons/menu.js'
import MessageCircle from 'lucide-vue-next/dist/esm/icons/message-circle.js'
import Minimize2 from 'lucide-vue-next/dist/esm/icons/minimize-2.js'
import Moon from 'lucide-vue-next/dist/esm/icons/moon.js'
import Music from 'lucide-vue-next/dist/esm/icons/music.js'
import Pin from 'lucide-vue-next/dist/esm/icons/pin.js'
import Rss from 'lucide-vue-next/dist/esm/icons/rss.js'
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import Shuffle from 'lucide-vue-next/dist/esm/icons/shuffle.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Sun from 'lucide-vue-next/dist/esm/icons/sun.js'
import Tag from 'lucide-vue-next/dist/esm/icons/tag.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import Timer from 'lucide-vue-next/dist/esm/icons/timer.js'
import User from 'lucide-vue-next/dist/esm/icons/user.js'
import Users from 'lucide-vue-next/dist/esm/icons/users.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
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
  camera: Camera,
  check: Check,
  circle: Circle,
  'circle-check': CircleCheck,
  coffee: Coffee,
  more: Ellipsis,
  'eye-off': EyeOff,
  feather: Feather,
  gift: Gift,
  'image-plus': ImagePlus,
  images: Images,
  'list-checks': ListChecks,
  loading: LoaderCircle,
  'map-pin': MapPin,
  moments: MessageSquareHeart,
  'notebook-pen': NotebookPen,
  party: PartyPopper,
  pencil: Pencil,
  plane: Plane,
  plus: Plus,
  send: Send,
  'shopping-bag': ShoppingBag,
  smile: Smile,
  star: Star,
  trash: Trash2,
  upload: Upload,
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
