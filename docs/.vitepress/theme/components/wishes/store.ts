/*
 * 页面上显示的心愿清单，心愿页和侧栏卡片共用。
 * 一开始是网站构建时的数据；博主在页面上改过以后换成仓库里最新的内容，不用等网站更新。
 */
import { shallowRef } from 'vue'
import { data } from './wishes.data'
import type { Wish } from './wishes'

export const wishes = shallowRef<Wish[]>(data)
