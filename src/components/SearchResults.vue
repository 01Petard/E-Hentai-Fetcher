<!--
  [INPUT]: 搜索结果、展示视图、分页与站点状态、标签数据、收藏与阅读进度。
  [OUTPUT]: 结果标题与分页/视图切换、四种画廊展示与新增角标、标签搜索、位置恢复、封面自动退避重试、对比选择、错误与续载状态。
  [POS]: 置于首页 search-hero 与本机书库之后，作为结果区唯一视图组件。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue';
import UiIcon from './UiIcon.vue';
import SearchCover from './SearchCover.vue';
import SearchSkeleton from './SearchSkeleton.vue';
import TorrentDropdown from './TorrentDropdown.vue';
import GalleryCompare from './GalleryCompare.vue';
import {displayImageUrl} from '../lib/sourceSite.js';
import {localGalleryUrl} from '../lib/parseDetails.js';
import {libraryGalleryUrl} from '../lib/galleryLibrary.js';
import {galleryId, siteModeLabels, siteModes} from '../lib/fusionSearch.js';

const props = defineProps({
  result: Object, dirty: Boolean, filters: Object, categoryMask: Number,
  loading: Boolean,
  view: {type: String, required: true},
  preferences: {type: Object, required: true},
  error: {type: String, default: ''},
  rawResponse: {type: String, default: ''},
  searchErrorKind: {type: String, default: ''},
  handoff: Boolean,
  pageIndex: Number,
  firstPageIndex: Number,
  pageDirection: {type: String, default: 'next'},
  appended: Boolean,
  appendLoading: Boolean,
  appendError: {type: String, default: ''},
  resultsSiteMode: {type: String, default: 'eh'},
  fusionNotice: {type: String, default: ''},
  activeQuickLink: {type: String, default: ''},
  siteHomeUrl: {type: String, default: '/'},
  similarOrigin: Boolean,
  similarGallery: {type: String, default: ''},
  tagTranslations: {type: Object, default: () => ({})},
  tagDetails: {type: Object, default: () => ({})},
  favorites: {type: Array, default: () => []},
  recentReading: {type: Array, default: () => []},
  clock: {type: Number, default: 0},
  plainText: {type: Function, required: true},
});
const emit = defineEmits([
  'relax', 'resubmit', 'tag', 'notify', 'update:view', 'back', 'select-site', 'navigate', 'append', 'retry', 'retry-fusion',
  'open-settings', 'toggle-favorite', 'leave-result',
]);

const paginationOptions = [
  { key: 'first', label: '首页', icon: 'first' },
  { key: 'prev', label: '上一页', icon: 'previous' },
  { key: 'next', label: '下一页', icon: 'next' },
  { key: 'last', label: '末页', icon: 'last' },
];
const position = ref(0);
const viewed = ref(new Set());
const newGalleryIds = computed(() => new Set(props.result?.newIds));
const galleryKey = url => url?.match(/\/g\/(\d+)\//)?.[1] || url;
const visitedKey = 'gallery-lens.opened';
try { viewed.value = new Set(JSON.parse(sessionStorage.getItem(visitedKey))); } catch { /* 仅保留本页状态。 */ }
const progress = computed(() => new Map(props.recentReading.map(item => [item.url, item.page >= item.total ? '已读完' : '读至 ' + item.page + ' 页'])));
const sourceStats = computed(() => {
  const stats = props.result?.stats;
  if (!stats?.length) return '';
  const sides = ['e-hentai.org','exhentai.org'].map(site => {
    const rows = stats.filter(row => row.site === site);
    return rows.length ? new Set(rows.flatMap(row => row.ids)) : null;
  });
  const labels = sides.map((ids,index) => (index ? 'EX ' : 'EH ') + (ids ? ids.size + ' 条' : props.loading || props.appendLoading ? '加载中' : '不可用'));
  if (sides.every(Boolean)) {
    const shared = [...sides[1]].filter(id => sides[0].has(id)).length;
    labels.push('去重 ' + shared + ' 条','EX 独占 ' + (sides[1].size - shared) + ' 条');
  }
  return labels.join(' · ');
});
let anchor;
let frame;
function trackPosition() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const list = resultsList.value;
    if (!list || window.scrollY < 350) { anchor = null; position.value = 0; return; }
    const cards = list.querySelectorAll('article[data-gallery]');
    const index = Array.prototype.findIndex.call(cards, card => {
      const rect = card.getBoundingClientRect();
      return rect.bottom > 72 && rect.top < innerHeight;
    });
    position.value = index < 0 ? 0 : index + 1;
    anchor = index < 0 ? null : {key:galleryKey(cards[index].dataset.gallery), top:cards[index].getBoundingClientRect().top};
  });
}
function preservePosition() {
  const old = anchor;
  if (!old || window.scrollY < 350) return;
  nextTick(() => {
    const card = [...(resultsList.value?.children || [])].find(node => galleryKey(node.dataset.gallery) === old.key);
    if (card) window.scrollBy({top:card.getBoundingClientRect().top - old.top, behavior:'instant'});
    trackPosition();
  });
}
watch([() => props.view, () => props.preferences.searchColumns, () => props.preferences.mobileSingleColumn], preservePosition);
watch(() => props.result?.items.map(item => item.url), (items, previous) => {
  if (items && previous && previous.some((url,i) => url !== items[i])) preservePosition();
});
async function copyTag() {
  try { await navigator.clipboard.writeText(tagPopover.value.key); emit('notify','标签已复制','success'); }
  catch { emit('notify','无法复制标签','error'); }
}
function top() { window.scrollTo({top:0,behavior:'instant'}); }
const comparisonItems = ref([]);
const comparisonOpen = ref(false);
const resultsHeading = ref(null);
const resultsList = ref(null);
const resultsEnd = ref(null);
const tagPopover = ref(null);
const tagPopoverElement = ref(null);
let tagTextCache = new Map();

const favoriteUrls = computed(() => new Set(props.favorites.map(item => item.url)));
const readingByUrl = computed(() => new Map(props.recentReading.map(item => [item.url, item.page / item.total])));
const totalPages = computed(() => !props.handoff && props.result?.total
  ? Math.max((props.pageIndex ?? 0) + 1, Math.ceil(props.result.total / props.preferences.searchPageSize)) : null);
const visiblePages = computed(() => {
  if (!props.result || props.pageIndex === null) return '–';
  if (props.appended && props.firstPageIndex !== null) return `${props.firstPageIndex + 1}–${props.pageIndex + 1}`;
  return props.pageIndex + 1;
});
const pagePosition = computed(() => {
  if (props.handoff || !props.result?.items.length || !props.result.total || props.firstPageIndex === null) return null;
  const last = !props.result.pages.next;
  const first = !props.result.pages.prev;
  const index = props.firstPageIndex;
  const size = props.preferences.searchPageSize;
  const start = last && !first
    ? Math.max(0, 100 - props.result.items.length / props.result.total * 100)
    : Math.min(100, index * size / props.result.total * 100);
  const end = last ? 100 : Math.min(100, (index * size + props.result.items.length) / props.result.total * 100);
  return {
    start: Math.round(start * 10) / 10,
    end: Math.round(end * 10) / 10,
    label: props.appended ? `第 ${visiblePages.value} 页` : first ? '首页' : last ? '末页' : `约第 ${index + 1} 页`,
  };
});

function toggleComparison(item, event) {
  if (event.target.closest('a, button, input, img, [role="button"]')) return;
  const selected = comparisonItems.value.some(entry => entry.url === item.url);
  if (selected) comparisonItems.value = comparisonItems.value.filter(entry => entry.url !== item.url);
  else if (comparisonItems.value.length < 2) comparisonItems.value = [...comparisonItems.value, item];
}

function isSimilarOrigin(item) {
  try { return props.similarGallery && new URL(item.url).pathname === props.similarGallery; } catch { return false; }
}

function tagText(tag) {
  if (!props.preferences.translateTags) return tag.original;
  const translated = props.tagTranslations[tag.key];
  if (!translated) return tag.original;
  if (!tagTextCache.has(tag.key)) {
    const document = new DOMParser().parseFromString(translated, 'text/html');
    tagTextCache.set(tag.key, document.body.textContent.trim() || tag.original);
  }
  return tagTextCache.get(tag.key);
}

function relativePublished(published) {
  if (!published || !props.preferences.relativeTime) return published || '时间未知';
  const date = new Date(published.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return published;
  const minutes = Math.floor((props.clock - date.getTime()) / 60000);
  if (minutes < -5 || minutes >= 30 * 24 * 60) return published.slice(0, 10);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return `${Math.floor(minutes / 1440)} 天前`;
}

function tagLinks(html) {
  if (!html) return [];
  const document = new DOMParser().parseFromString(html, 'text/html');
  return [...document.querySelectorAll('a[href]')].flatMap(anchor => {
    try {
      const url = new URL(anchor.getAttribute('href'));
      return ['http:', 'https:'].includes(url.protocol) ? [{ label: anchor.textContent.trim() || url.hostname, url: url.href }] : [];
    } catch { return []; }
  });
}

function openTagDetails(tag, event) {
  if (!props.preferences.tagDetails || !tag.key) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const width = Math.min(340, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  const top = rect.bottom + 8 + 280 < window.innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - 280);
  const details = props.tagDetails[tag.key] || {};
  tagPopover.value = {
    key: tag.key,
    name: props.plainText(props.tagTranslations[tag.key]) || tag.original,
    intro: props.plainText(details.intro),
    links: tagLinks(details.links),
    style: { left: `${left}px`, top: `${top}px`, width: `${width}px`, maxHeight: `${Math.max(120, window.innerHeight - top - 12)}px` },
  };
}

function closeTagPopover() { tagPopover.value = null; }

function closeTagPopoverOnOutsideClick(event) {
  if (tagPopover.value && !tagPopoverElement.value?.contains(event.target) && !event.target.closest?.('.tag-detail-trigger')) {
    tagPopover.value = null;
  }
}

function onLeaveResult(event, item) {
  if (!props.preferences.privacyMode && props.preferences.immersiveSaveProgress) {
    viewed.value.add(item.url);
    try { sessionStorage.setItem(visitedKey,JSON.stringify([...viewed.value].slice(-300))); } catch { /* 当前页仍可显示。 */ }
  }
  const offset = event.currentTarget.closest('article')?.getBoundingClientRect().top ?? 0;
  emit('leave-result', event, item, offset);
}

watch(() => props.tagTranslations, () => { tagTextCache = new Map(); }, {flush: 'sync'});

onMounted(() => {
  window.addEventListener('scroll', trackPosition, {passive:true});
  window.addEventListener('resize', preservePosition);
  document.addEventListener('pointerdown', closeTagPopoverOnOutsideClick);
  window.addEventListener('resize', closeTagPopover);
});

onUnmounted(() => {
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll', trackPosition);
  window.removeEventListener('resize', preservePosition);
  document.removeEventListener('pointerdown', closeTagPopoverOnOutsideClick);
  window.removeEventListener('resize', closeTagPopover);
});

defineExpose({
  closeTagPopover,
  scrollToHeading: () => resultsHeading.value?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }),
  findGalleryElement: url => Array.from(resultsList.value?.children || []).find(item => item.dataset.gallery === url),
  endTop: () => resultsEnd.value?.getBoundingClientRect().top ?? null,
});
</script>

<template>
  <section class="results-section" aria-labelledby="results-title" :aria-busy="loading">
    <button v-if="position && !comparisonItems.length" class="position-chip" type="button" title="返回顶部" @click="top">{{ (firstPageIndex || 0) * preferences.searchPageSize + position }} / {{ result?.total || result?.items.length }} ↑</button>
    <div v-if="dirty && result" class="result-actions">搜索条件已修改 <button type="button" @click="emit('resubmit')">重新搜索</button></div>
    <div v-if="comparisonItems.length" class="compare-actions" role="region" aria-label="画廊对比操作">
      <button v-for="entry in comparisonItems" :key="entry.url" type="button" :title="'移除 ' + entry.title" @click="comparisonItems = comparisonItems.filter(row => row.url !== entry.url)"><img v-if="entry.image" :src="displayImageUrl(entry.image)" width="22" height="30" alt="" />{{ entry.title.slice(0,12) }} ×</button>
      <span>已选择 {{ comparisonItems.length }} / 2 个画廊</span>
      <button type="button" :disabled="comparisonItems.length !== 2" @click="comparisonOpen = true">对比画廊</button>
      <button type="button" @click="comparisonItems = []">清除选择</button>
    </div>
    <div ref="resultsHeading" class="results-heading" data-onboarding="results">
      <div>
        <button v-if="similarOrigin" type="button" class="settings-action-button" @click="emit('back')">返回上一画廊</button>
        <div class="results-summary">
          <div>
            <div class="results-title-row">
              <h2 id="results-title">搜索结果 <span class="total-pill" :class="{ 'is-placeholder': result?.total == null }">{{ result?.total != null ? `${result.approximate ? '约 ' : ''}${result.total.toLocaleString()} 条` : loading ? '搜索中…' : '—' }}</span></h2>
              <div class="site-choice" role="group" aria-label="访问站点">
                <button v-for="mode in siteModes" :key="mode" type="button" :aria-pressed="resultsSiteMode === mode" :title="mode === 'fusion' ? '融合 EH 与 EX' : mode === 'ex' ? 'ExHentai' : 'E-Hentai'" @click="emit('select-site', mode)">{{ siteModeLabels[mode] }}</button>
              </div>
              <details v-if="sourceStats" class="fusion-stats"><summary>来源</summary>本批源页 · {{ sourceStats }}</details>
              <p v-if="fusionNotice" class="fusion-fallback-note" role="status" :title="fusionNotice"><UiIcon name="alert" :size="14" /><span>{{ fusionNotice }}</span><button v-if="resultsSiteMode === 'fusion'" type="button" @click="emit('retry-fusion')">重新加载</button></p>
            </div>
            <small class="page-count" :class="{ 'is-placeholder': !result }"><template v-if="result"><template v-if="pagePosition && !result.approximate && firstPageIndex * preferences.searchPageSize + result.items.length <= result.total">{{ firstPageIndex * preferences.searchPageSize + 1 }}–{{ firstPageIndex * preferences.searchPageSize + result.items.length }} / {{ result.total }}</template><template v-else>{{ appended ? '已显示' : '本页' }} {{ result.items.length }} 个条目</template><span v-if="activeQuickLink"> · {{ activeQuickLink }}</span></template><span v-else class="search-placeholder page-count-placeholder" aria-hidden="true"></span></small>
          </div>
        </div>
      </div>
      <nav class="pagination" aria-label="上方分页">
        <button v-for="page in paginationOptions.slice(0, 2)" :key="page.key" type="button" :disabled="!result || loading || appendLoading || !result.pages[page.key]" :aria-label="page.label" :title="page.label" @click="emit('navigate', page.key)"><UiIcon :name="page.icon" :size="15" /></button>
        <span class="pagination-current" aria-live="polite">{{ visiblePages }}<template v-if="totalPages"> / {{ result.approximate ? '约 ' : '' }}{{ totalPages }}</template></span>
        <button v-for="page in paginationOptions.slice(2)" :key="page.key" type="button" :disabled="!result || loading || appendLoading || !result.pages[page.key]" :aria-label="page.label" :title="page.label" @click="emit('navigate', page.key)"><UiIcon :name="page.icon" :size="15" /></button>
      </nav>
      <div class="view-switch" :data-view="view" role="group" aria-label="展示形式">
        <button type="button" :aria-pressed="view === 'thumbnail'" aria-label="缩略图模式" @click="emit('update:view', 'thumbnail')"><UiIcon name="grid" :size="16" /> <span>缩略图</span></button>
        <button type="button" :aria-pressed="view === 'waterfall'" aria-label="瀑布流模式" @click="emit('update:view', 'waterfall')"><UiIcon name="columns" :size="17" /> <span>瀑布流</span></button>
        <button type="button" :aria-pressed="view === 'expanded'" aria-label="扩展模式" @click="emit('update:view', 'expanded')"><UiIcon name="list" :size="17" /> <span>扩展</span></button>
        <button type="button" :aria-pressed="view === 'minimal'" aria-label="最小化模式" @click="emit('update:view', 'minimal')"><UiIcon name="rows" :size="16" /> <span>最小化</span></button>
      </div>
    </div>
    <div v-if="pagePosition || loading || result" class="page-position" :class="{ 'is-placeholder': !pagePosition }" :title="pagePosition ? `${pagePosition.label} · 结果位置约 ${pagePosition.start}%–${pagePosition.end}%（按结果总数估算）` : undefined" role="group" :aria-label="pagePosition ? `结果位置约 ${pagePosition.start}% 到 ${pagePosition.end}%` : '结果位置'" :aria-hidden="pagePosition ? undefined : 'true'">
      <div class="page-position-track" role="progressbar" :aria-valuenow="pagePosition?.end ?? 0" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="pagePosition ? `约 ${pagePosition.start}% 到 ${pagePosition.end}%` : undefined" aria-label="结果位置"><span v-if="pagePosition" :style="{ left: `${pagePosition.start}%`, width: `${pagePosition.end - pagePosition.start}%` }"></span></div>
    </div>

    <div v-if="error" class="message error-message" role="alert"><span class="message-icon error-icon"><UiIcon name="alert" :size="25" /></span><strong>{{ searchErrorKind === 'ban' ? '源站已临时封禁当前 IP' : '暂时无法展示结果' }}</strong><p>{{ error }}</p><details v-if="rawResponse" class="response-source"><summary>技术详情 · 原始 HTML 响应</summary><textarea readonly :value="rawResponse" aria-label="原始 HTML 响应"></textarea></details><div class="message-actions"><button v-if="searchErrorKind === 'auth'" type="button" @click="emit('open-settings')"><UiIcon name="settings" :size="16" /> 打开系统配置</button><button v-else-if="searchErrorKind !== 'ban'" type="button" @click="emit('retry')">重试</button><a v-if="searchErrorKind === 'format'" :href="siteHomeUrl" target="_blank" rel="noopener noreferrer">检查 Extended 模式</a><button v-if="searchErrorKind === 'network' && resultsSiteMode !== 'fusion'" type="button" @click="emit('select-site', resultsSiteMode === 'eh' ? 'ex' : 'eh')">切换站点</button><a href="/debug"><UiIcon name="external" :size="15" /> 前往调试页</a></div></div>
    <SearchSkeleton :single="preferences.mobileSingleColumn" v-if="loading && !result" :view="view" :columns="preferences.searchColumns" :style="{ '--thumb-columns': preferences.searchColumns }"/>
    <div v-else-if="!result && !error" class="message empty-state"><span class="message-icon"><UiIcon name="search" :size="29" /></span><strong>从一次搜索开始</strong><p>输入关键词，按需调整高级筛选，结果会显示在这里</p></div>
    <template v-else-if="result">
      <div v-if="!result.items.length" class="message empty-state"><span class="message-icon"><UiIcon name="search" :size="29" /></span><strong>没有找到匹配的图库</strong><p>换个关键词或放宽筛选条件试试</p><div class="result-actions">
        <button v-if="filters.f_srdd" type="button" @click="emit('relax','f_srdd')">移除评分限制</button>
        <button v-if="categoryMask || Object.keys(filters).some(k => k !== 'advanced' && filters[k])" type="button" @click="emit('relax')">清空筛选</button>
        <button v-if="resultsSiteMode !== 'fusion'" type="button" @click="emit('select-site','fusion')">切换融合搜索</button>
      </div></div>
      <div v-else ref="resultsList" class="gallery" :class="view" :style="view === 'thumbnail' ? { '--thumb-columns': preferences.searchColumns } : undefined">
        <div v-if="view === 'minimal'" class="minimal-header" aria-hidden="true"><span>类型</span><span>日期</span><span>评分 / 种子</span><span>标题 / 关键信息</span><span>页数</span></div>
        <template v-for="(item, index) in result.items" :key="item.url || index">
          <div v-if="result.pageBreaks?.[index]" class="search-page-divider" role="separator" :aria-label="result.pageBreaks[index]">{{ result.pageBreaks[index] }} · {{ (firstPageIndex || 0) * preferences.searchPageSize + index + 1 }}–{{ (firstPageIndex || 0) * preferences.searchPageSize + Math.min(result.items.length,index + preferences.searchPageSize) }}</div>
          <article class="gallery-item" :class="{'is-new': newGalleryIds.has(galleryId(item.url)), 'visited': preferences.immersiveSaveProgress && !preferences.privacyMode && viewed.has(item.url), 'compare-selected': comparisonItems.some(entry => entry.url === item.url), 'is-exclusive': item.exclusive}" :data-gallery="item.url" :tabindex="item.url ? 0 : undefined" :aria-label="`画廊 ${item.title}，按回车选择对比`" @click="item.url && toggleComparison(item, $event)" @keydown.enter.self.prevent="item.url && toggleComparison(item, $event)" @keydown.space.self.prevent="item.url && toggleComparison(item, $event)">
            <span v-if="isSimilarOrigin(item)" class="similar-origin-badge">当前画廊</span>
            <template v-if="view === 'minimal'">
              <div class="minimal-category"><span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span></div>
              <time :datetime="item.published.replace(' ', 'T')" :title="item.published" class="minimal-date">{{ relativePublished(item.published) }}</time>
              <div class="minimal-meta"><span v-if="item.ratingPosition" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"
                                              aria-label="站点星级" class="rating-stars"
                                              role="img"></span>
                <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link" label="种子" :icon-size="13"/>
                <span v-else class="no-torrent">暂无种子</span></div>
              <div class="minimal-content"><h3 class="item-title"><span v-if="newGalleryIds.has(galleryId(item.url))" class="new-sticker" role="img" aria-label="新增画廊">NEW</span><small v-if="progress.has(item.url)" class="read-status">{{ progress.get(item.url) }}</small><a :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" :title="item.title" @click="onLeaveResult($event, item)">{{ item.title }}</a></h3>
                <div v-if="item.tagGroups.length" class="minimal-tags"><span v-for="group in item.tagGroups" :key="group.label"><b>{{ group.label }}：</b><template
                    v-for="(tag, tagIndex) in group.values" :key="tag.key || tag.original"><button v-if="preferences.tagDetails && tag.key" type="button" class="tag-detail-trigger" :title="tag.key"
                                                                                                   @click="openTagDetails(tag, $event)">{{ tagText(tag) }}</button><span v-else
                                                                                                                                                                     :title="tag.key || tag.original">{{
                    tagText(tag)
                  }}</span><template v-if="tagIndex < group.values.length - 1"> · </template></template></span></div>
                <div class="minimal-preview"><SearchCover :key="item.image" :image="item.image" alt="" /></div>
                <button v-if="item.url" type="button" class="gallery-favorite" :aria-label="`收藏：${item.title}`" :aria-pressed="favoriteUrls.has(libraryGalleryUrl(item.url))" @click="emit('toggle-favorite', item)"><UiIcon name="bookmark" :size="15" /></button>
              </div>
              <div class="minimal-pages">{{ item.pages || '页数未知' }}</div>
            </template>
            <template v-else>
              <a class="item-image" :aria-label="`封面：${item.title}`" :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" @click="onLeaveResult($event, item)">
                <span v-if="newGalleryIds.has(galleryId(item.url))" class="new-sticker" role="img" aria-label="新增画廊">NEW</span>
                <SearchCover :key="item.image" :image="item.image" :alt="item.title" :matte="view === 'thumbnail'" />
                <template v-if="view === 'thumbnail'">
                  <span class="cover-pages">{{ item.pages.match(/^\d+/)?.[0] || '?' }} 页</span>
                  <span v-if="item.ratingPosition" class="cover-rating rating-stars" role="img" aria-label="站点星级" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"></span>
                  <span v-if="item.url && readingByUrl.has(libraryGalleryUrl(item.url))" class="cover-progress" :style="{width: readingByUrl.get(libraryGalleryUrl(item.url)) * 100 + '%'}"></span>
                </template>
              </a>
              <h3 class="item-title"><small v-if="progress.has(item.url)" class="read-status">{{ progress.get(item.url) }}</small><a :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" :title="item.title" @click="onLeaveResult($event, item)">{{ item.title }}</a></h3>
              <div class="item-main"><span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span><span v-if="view !== 'thumbnail' && item.ratingPosition" class="rating-stars" role="img" aria-label="站点星级" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"></span><button v-if="item.url" type="button" class="gallery-favorite" :aria-label="`收藏：${item.title}`" :aria-pressed="favoriteUrls.has(libraryGalleryUrl(item.url))" @click="emit('toggle-favorite', item)"><UiIcon name="bookmark" :size="15" /></button></div>
              <div class="item-details">
                <span v-if="view === 'thumbnail' && item.uploader" class="card-uploader" :title="item.uploader">{{ item.uploader }}</span>
                <time :datetime="item.published.replace(' ', 'T')" :title="item.published">
                  <UiIcon :size="14" name="calendar"/>
                  {{ view !== 'thumbnail' ? (item.published || '时间未知') : relativePublished(item.published) }}
                </time>
                <span v-if="view !== 'thumbnail'" :title="item.pages" class="item-pages"><UiIcon :size="14" name="book"/>{{ item.pages || '页数未知' }}</span>
                <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link item-torrent" label="种子" title="打开种子" :icon-size="14"/>
                <span v-else-if="view === 'expanded'" class="no-torrent item-torrent"><UiIcon :size="14" name="download"/>暂无种子</span></div>
              <div class="item-extra"><a v-if="item.uploaderUrl" :href="item.uploaderUrl" target="_blank" rel="noopener noreferrer">上传者：{{ item.uploader }}</a><div v-for="group in item.tagGroups" :key="group.label" class="tag-group"><span>{{ group.label }}</span><div><template v-for="tag in group.values" :key="tag.key || tag.original"><button v-if="preferences.tagDetails && tag.key" type="button" class="tag tag-detail-trigger" :title="tag.key" @click="openTagDetails(tag, $event)">{{ tagText(tag) }}</button><span v-else class="tag" :title="tag.key || tag.original">{{ tagText(tag) }}</span></template></div></div></div>
            </template>
          </article>
        </template>
      </div>
      <div v-if="result.items.length" ref="resultsEnd">
        <p v-if="appendLoading" class="search-loading-note search-page-divider" role="status">正在加载下一页…</p>
        <div v-else-if="appendError" class="search-loading-note">
          <p role="alert">下一页加载失败：{{ appendError }}</p>
          <button type="button" class="settings-action-button" @click="emit('append')">重试加载</button>
        </div>
        <div v-else-if="!preferences.searchAutoLoad && result.pages.next" class="message-actions">
          <button type="button" @click="emit('append')">加载更多 <UiIcon name="chevron-down" :size="15" /></button>
        </div>
        <p v-else-if="appended && !result.pages.next" class="search-loading-note" role="status">已到最后一页</p>
      </div>
    </template>

    <GalleryCompare v-if="comparisonOpen" :items="comparisonItems" @close="comparisonOpen = false" />
    <Teleport to="body">
      <aside v-if="tagPopover" ref="tagPopoverElement" class="tag-detail-popover" :style="tagPopover.style" :aria-label="`${tagPopover.key} 标签详情`">
        <div class="tag-detail-heading"><div><strong>{{ tagPopover.name }}</strong><small>{{ tagPopover.key }}</small></div><button type="button" aria-label="关闭标签详情" @click="tagPopover = null"><UiIcon name="x" :size="16" /></button></div>
        <div class="result-actions">
          <button v-for="[action,label] in [['only','单独搜索'],['include','加入搜索'],['exclude','排除']]" :key="action" type="button" @click="emit('tag',tagPopover.key,action); closeTagPopover()">{{ label }}</button>
          <button type="button" @click="copyTag">复制</button>
        </div>
        <p>{{ tagPopover.intro || '暂无标签介绍' }}</p>
        <div v-if="tagPopover.links.length" class="tag-detail-links"><a v-for="link in tagPopover.links" :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.label }}<UiIcon name="external" :size="12" /></a></div>
      </aside>
    </Teleport>
  </section>
</template>

<style scoped>
.result-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:8px 0; font-size:var(--fs-caption); }
.result-actions button,.position-chip,.fusion-stats { border:1px solid var(--border); border-radius:8px; background:var(--paper-0); color:var(--interaction); padding:6px 9px; cursor:pointer; font-size:var(--fs-caption); }
.position-chip,.results-section .compare-actions { position:fixed; z-index:48; right:16px; bottom:18px; box-shadow:0 6px 22px #0002; }
.results-section .compare-actions { transform:none; margin:auto; width:fit-content; max-width:94vw; left:16px; flex-wrap:wrap; background:var(--paper-0); padding:10px; border-radius:10px; }
.compare-actions button { display:inline-flex; align-items:center; gap:4px; }
.visited .item-title a { opacity:.65; }
.read-status { color:var(--interaction); font-size:var(--fs-caption); margin-right:6px; }

.gallery .is-new .item-image { position: relative; }
.new-sticker {
    position: absolute;
    z-index: 3;
    top: 4px;
    left: 4px;
    display: grid;
    place-items: center;
    width: 52px;
    height: 36px;
    transform: rotate(-10deg);
    filter: drop-shadow(0 1px 1px #38140770);
    pointer-events: none;
    color: white;
    font: italic 1000 14px/1 Arial, sans-serif;
    letter-spacing: -.6px;
    text-shadow: 0 1px #92101b;
}
.new-sticker::before, .new-sticker::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: #ffe55c;
    clip-path: polygon(0 50%,10% 39%,3% 22%,19% 23%,17% 6%,33% 15%,40% 0,51% 12%,62% 0,68% 14%,84% 6%,82% 23%,97% 21%,90% 40%,100% 50%,90% 61%,97% 78%,81% 77%,83% 94%,67% 85%,60% 100%,49% 88%,38% 100%,32% 86%,16% 94%,18% 77%,3% 79%,10% 60%);
}
.new-sticker::after { inset: 2px; background: #d71931; }
.gallery.thumbnail .new-sticker { top: 34px; }
.gallery.minimal .is-new .minimal-content .item-title { display: flex; align-items: center; }.minimal-content .new-sticker { flex: none; position: relative; inset: auto; margin-right: 4px; width: 42px; height: 26px; font-size: 11px; }
.similar-origin-badge { position: absolute; z-index: 3; right: 6px; bottom: 6px; padding: 2px 6px; background: var(--surface); border: 1px solid var(--border); color: var(--text-primary); font-size: var(--fs-caption); }
.compare-actions { position: fixed; z-index: 80; bottom: 24px; left: 50%; transform: translateX(-50%); display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px; background: var(--surface); border: 1px solid var(--border); box-shadow: 0 6px 24px #0004; }
.gallery-item.compare-selected { outline: 2px solid var(--text-accent); outline-offset: -2px; }
.compare-actions button, .compare-select { border: 1px solid var(--border); background: var(--surface); color: var(--text-primary); padding: 5px 10px; cursor: pointer; }
.compare-actions button:disabled, .compare-select:disabled { opacity: .5; cursor: default; }
.compare-select[aria-pressed='true'] { color: var(--text-accent); border-color: currentColor; }
.results-summary { display: flex; align-items: center; gap: var(--space-4); max-width: 100%; }
.results-summary > div { min-width: 0; max-width: 100%; }
/* 标题与数量按中心线对齐，避免不同字号的基线偏移。 */
.results-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); min-width: 0; max-width: 100%; }
.results-title-row h2 { display: flex; align-items: center; gap: var(--space-2); }
.results-title-row .fusion-stats { padding: 0 var(--space-2); border-radius: var(--radius-1); line-height: 22px; }
.results-title-row .total-pill { height: 24px; margin: 0; min-width: 72px; justify-content: center; }
.results-title-row .site-choice { height: 24px; padding: 1px; gap: 1px; border-radius: var(--radius-1); }
.results-title-row .site-choice button { height: 20px; min-height: 20px; padding-block: 0; padding-inline: var(--space-2); border-radius: 2px; line-height: 20px; }
/* 数量先用文案占位，加载完成后只替换数字，避免整块骨架跳动。 */
.total-pill.is-placeholder { min-width: 72px; justify-content: center; color: var(--text-muted, #849487) !important; }
.page-count.is-placeholder { display: flex; align-items: center; height: 18px; line-height: 1; }
.page-count-placeholder { display: inline-block; width: 176px; height: 12px; margin: 0; }
@media (max-width: 760px) { .page-count.is-placeholder { display: none; } }
.fusion-fallback-note { display: inline-flex; flex: 1 1 120px; align-items: center; gap: var(--space-1); min-width: 0; max-width: 100%; margin: 0; color: var(--text-muted, #87968b); font-size: var(--fs-caption); line-height: 24px; }
.fusion-fallback-note > svg { flex: none; }
.fusion-fallback-note > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fusion-fallback-note button { flex: none; padding: 0; border: 0; background: transparent; color: var(--text-accent, #315e43); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
@media (min-width: 961px) {
    .results-heading > .pagination,
    .results-heading > .view-switch { transform: translateY(-11px); }
}
</style>
