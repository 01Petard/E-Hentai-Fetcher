<!--
  [INPUT]: 全部与当前站点可见的跟踪画廊、跟踪面板展开状态。
  [OUTPUT]: 头部画廊跟踪入口与空状态提示，编辑入口指向系统配置。
  [POS]: 置于 search-shelves 容器内，与快速导航并列。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import UiIcon from './UiIcon.vue';
import {localGalleryUrl} from '../lib/parseDetails.js';

const props = defineProps({
  favorites: {type: Array, default: () => []},
  visibleFavorites: {type: Array, default: () => []},
  expanded: Boolean,
});
const emit = defineEmits(['update:expanded', 'edit']);
</script>

<template>
  <nav class="quick-searches favorite-galleries" aria-label="画廊跟踪">
    <button class="shelf-toggle" type="button" :aria-expanded="expanded" @click="emit('update:expanded', !expanded)"><UiIcon name="book" :size="15"/>画廊跟踪<UiIcon name="chevron-down" :size="13"/></button>
    <div class="quick-search-heading">
      <span class="quick-search-label"><UiIcon name="book" :size="15" /> 画廊跟踪</span>
      <button class="quick-search-edit" type="button" @click="emit('edit')">编辑</button>
    </div>
    <div class="quick-search-list">
      <a v-for="item in visibleFavorites" :key="item.url" class="favorite-link" :href="localGalleryUrl(item.url)" :title="item.title"><span class="favorite-title">{{ item.title }}</span><UiIcon name="arrow-right" :size="12" /></a>
      <button v-if="!visibleFavorites.length" type="button" class="add-gallery quick-search-save" @click="emit('edit')"><UiIcon name="plus" :size="13"/>添加画廊</button>
      <span v-if="!visibleFavorites.length && favorites.length" class="favorite-empty">另一个站点有 {{ favorites.length }} 个跟踪项</span>
    </div>
  </nav>
</template>
