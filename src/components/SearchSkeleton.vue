<!--
  [INPUT]: 接收视图、列数和手机单列偏好。
  [OUTPUT]: 按当前断点和视图生成缩略图、瀑布流、扩展或最小化占位。
  [POS]: 与首页结果网格共享布局。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onBeforeUnmount, onMounted, ref} from 'vue';

const props = defineProps({
  view: {type: String, default: 'thumbnail'},
  single: Boolean,
  columns: {type: Number, default: 5},
});

const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth);
function onResize() { viewportWidth.value = window.innerWidth; }
onMounted(() => window.addEventListener('resize', onResize, {passive: true}));
onBeforeUnmount(() => window.removeEventListener('resize', onResize));

// 与 system.css 中 .gallery.thumbnail 的响应式列数保持一致，确保占位卡片铺满整行。
const effectiveColumns = computed(() => {
  const preferred = Math.max(1, Math.trunc(props.columns) || 5);
  const width = viewportWidth.value;
  if (width <= 560) return props.single ? 1 : 2;
  if (width <= 760) return Math.min(preferred, 3);
  if (width <= 1080) return Math.min(preferred, 4);
  return preferred;
});

const isCardList = computed(() => props.view === 'waterfall' || props.view === 'expanded');
const skeletonCount = computed(() => {
  if (props.view === 'thumbnail') return effectiveColumns.value * 2;
  return isCardList.value ? 6 : 12;
});
</script>

<template>
  <div role="status">
    <span class="sr-only">正在获取搜索结果…</span>
    <div class="gallery search-skeleton" :class="view" aria-hidden="true">
      <div v-if="view === 'minimal'" class="minimal-header"><span>类型</span><span>日期</span><span>评分 / 种子</span><span>标题 / 关键信息</span><span>页数</span></div>
      <article v-for="item in skeletonCount" :key="item" class="gallery-item">
        <template v-if="view === 'minimal'">
          <div class="minimal-category"><span class="search-placeholder minimal-skeleton-category"></span></div>
          <span class="minimal-date search-placeholder minimal-skeleton-date"></span>
          <div class="minimal-meta"><span class="search-placeholder minimal-skeleton-meta"></span></div>
          <div class="minimal-content">
            <span class="item-title"><span class="search-placeholder minimal-skeleton-title"></span></span>
            <div class="minimal-tags"><span class="search-placeholder minimal-skeleton-tags"></span></div>
            <span class="search-placeholder minimal-skeleton-favorite"></span>
          </div>
          <span class="minimal-pages search-placeholder minimal-skeleton-pages"></span>
        </template>
        <template v-else>
          <span class="item-image search-placeholder">
            <span v-if="view === 'thumbnail'" class="search-placeholder skeleton-cover-pages"></span>
          </span>
          <h3 class="item-title"><span class="search-placeholder search-placeholder-title"></span></h3>
          <div class="item-main">
            <span class="search-placeholder skeleton-card-category"></span>
            <span v-if="isCardList" class="search-placeholder skeleton-card-favorite"></span>
          </div>
          <div class="item-details"><span class="search-placeholder search-placeholder-date"></span><span v-if="isCardList" class="search-placeholder search-placeholder-chip"></span></div>
          <div v-if="isCardList" class="item-extra"><span class="search-placeholder search-placeholder-line"></span></div>
        </template>
      </article>
    </div>
  </div>
</template>
