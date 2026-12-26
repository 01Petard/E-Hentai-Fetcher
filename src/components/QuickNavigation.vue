<!--
  [INPUT]: 快捷导航条目、当前站点、搜索与订阅状态。
  [OUTPUT]: 快捷导航入口、保存搜索链接与订阅搜索链接操作。
  [POS]: 置于 search-shelves 容器内，与画廊跟踪并列。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import UiIcon from './UiIcon.vue';
import {sourceUrl} from '../lib/sourceSite.js';
import {subscriptionsHref} from '../lib/subscriptionInbox.js';

const props = defineProps({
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
      <span class="quick-search-label"><UiIcon name="bookmark" :size="15" /> 快速导航</span>
      <button class="quick-search-edit" type="button" @click="emit('edit')">编辑</button>
    </div>
    <div class="quick-search-list">
      <button v-for="(item, index) in links" :key="`${item.url}-${index}`" type="button" :disabled="loading" :title="sourceUrl(item.url, useEx)" :aria-pressed="activeLink === item.label" @click="emit('select', item)">{{ item.label }}<UiIcon name="arrow-right" :size="12" /></button>
      <a v-if="currentSubscription && subscribedSource" class="favorite-link" :href="subscriptionsHref(subscribedSource)"><UiIcon name="bell" :size="13" /> 查看订阅</a>
      <button v-else type="button" class="quick-search-save quick-search-subscribe" :disabled="!currentSubscription || subscribing" @click="emit('subscribe')"><UiIcon name="plus" :size="13" /> 订阅搜索链接</button>
      <button type="button" class="quick-search-save" :disabled="!currentSavedSearch || isSearchSaved || savingSearch" @click="emit('save')"><UiIcon name="plus" :size="13" /> 保存搜索链接</button>
    </div>
  </nav>
</template>
