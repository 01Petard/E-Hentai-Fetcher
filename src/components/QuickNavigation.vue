<!--
  [INPUT]: 共享排序偏好、带新增数的快捷导航条目、当前站点、搜索与订阅状态。
  [OUTPUT]: 智能排序开关、带新增数的快捷导航入口、保存搜索链接与订阅搜索链接操作。
  [POS]: 置于 search-shelves 容器内，与我的收藏并列。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {preferences} from '../lib/appState.js';
import UiIcon from './UiIcon.vue';
import {sourceUrl} from '../lib/sourceSite.js';
import {subscriptionsHref} from '../lib/subscriptionInbox.js';

defineProps({
  links: {type: Array, default: () => []},
  loading: Boolean,
  activeLink: {type: String, default: ''},
  useEx: Boolean,
  currentSubscription: {type: String, default: ''},
  subscribedSource: {type: String, default: ''},
  currentSavedSearch: Object,
  isSearchSaved: Boolean,
  savingSearch: Boolean,
  subscribing: Boolean,
  expanded: Boolean,
});
const emit = defineEmits(['update:expanded', 'edit', 'select', 'subscribe', 'save']);
</script>

<template>
  <nav class="quick-searches" aria-label="快速导航">
    <button class="shelf-toggle" type="button" :aria-expanded="expanded" @click="emit('update:expanded', !expanded)"><UiIcon name="bookmark" :size="15"/>快速导航<UiIcon name="chevron-down" :size="13"/></button>
    <div class="quick-search-heading">
      <div class="navigation-title">
        <span class="quick-search-label"><UiIcon name="bookmark" :size="15" /> 快速导航</span>
        <label class="smart-sort" title="按更新频率智能调整排序，每小时检查首屏，打开后清除新增数">
          <input v-model="preferences.quickLinkSmartSort" type="checkbox" aria-label="按更新频率智能调整排序" />智能排序
        </label>
      </div>
      <button class="quick-search-edit" type="button" @click="emit('edit')">编辑</button>
    </div>
    <div class="quick-search-list">
      <button v-for="(item, index) in links" :key="`${item.url}-${item.sortOrder ?? index}`" type="button" :disabled="loading" :title="sourceUrl(item.url, useEx)" :aria-pressed="activeLink === item.label" @click="emit('select', item)">
        {{ item.label }}
        <span v-if="item.count" class="update-count" :aria-label="`新增 ${item.count} 个画廊`">{{ item.count }}</span>
        <UiIcon v-else name="arrow-right" :size="12" />
      </button>
      <a v-if="currentSubscription && subscribedSource" class="favorite-link" :href="subscriptionsHref(subscribedSource)"><UiIcon name="bell" :size="13" /> 查看订阅</a>
      <button v-else type="button" class="quick-search-save quick-search-subscribe" :disabled="!currentSubscription || subscribing" @click="emit('subscribe')"><UiIcon name="plus" :size="13" /> 订阅搜索链接</button>
      <button type="button" class="quick-search-save" :disabled="!currentSavedSearch || isSearchSaved || savingSearch" @click="emit('save')"><UiIcon name="plus" :size="13" /> 保存搜索链接</button>
    </div>
  </nav>
</template>

<style scoped>
.navigation-title { display: flex; flex-direction: column; gap: 6px; }
.smart-sort { display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-caption); color: var(--text-secondary); cursor: pointer; white-space: nowrap; }
.smart-sort input {
  appearance: none;
  display: inline-grid;
  align-items: center;
  box-sizing: border-box;
  width: 26px;
  height: 14px;
  margin: 0;
  padding: 2px;
  border: 0;
  border-radius: 3px;
  background: var(--text-secondary);
  cursor: pointer;
}
.smart-sort input::before {
  content: '';
  width: 10px;
  height: 10px;
  border-radius: 1px;
  background: white;
  transition: transform .16s ease;
}
.smart-sort input:checked { background: var(--interaction); }
.smart-sort input:checked::before { transform: translateX(12px); }
.smart-sort input:focus-visible { outline: 2px solid var(--interaction); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .smart-sort input::before { transition: none; }
}
.smart-sort:has(:checked) { color: var(--interaction); }
.update-count {
  min-width: 1.5em;
  padding: 0 .35em;
  border-radius: 1em;
  background: var(--interaction);
  color: var(--paper-0);
  font-size: 11px;
  line-height: 1.5;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 760px) {
  .navigation-title { flex-direction: row; gap: 12px; }
}
</style>
