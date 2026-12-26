<!--
  [INPUT]: 使用全站页眉。依赖搜索代理、转交地址、标签数据、浏览器存储和配置浮层事件。
  [OUTPUT]: 提供首页搜索、探索与缩略图/瀑布流/扩展/最小化四种结果布局、EH/EX/融合站点分段选择、种子下载下拉列表与续页分隔、连接验证、配置迁移和全站配置浮层。导航与链接设置统一编辑快捷导航和画廊跟踪。
  [POS]: 编排首页查询和结果列表，支持独立挂载系统配置。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch} from 'vue';
import {version as appVersion} from '../package.json';
import {buildSearchUrl} from './lib/search.js';
import {parseSearchHandoff} from './lib/searchHandoff.js';
import {requestSearchPage} from './lib/searchConnection.js';
import {browserSearchResultsLoader, firstSearchPage, loadSearchPage} from './lib/searchResults.js';
import {readSearchReturn, saveSearchReturn} from './lib/searchReturn.js';
import {buildTagSearchIndex} from './lib/tagSearchIndex.js';
import SearchSkeleton from './components/SearchSkeleton.vue';
import GalleryCompare from './components/GalleryCompare.vue';
import {localGalleryUrl} from './lib/parseDetails.js';
import {galleryCacheScopeKey, invalidateGalleryDetails} from './lib/galleryDetails.js';
import {readTagCache, refreshTagTranslations} from './lib/tagTranslations.js';
import UiIcon from './components/UiIcon.vue';
import SettingsSelect from './components/SettingsSelect.vue';
import OnboardingTour from './components/OnboardingTour.vue';
import PageMessage from './components/PageMessage.vue';
import {addSubscriptions, inboxKey, readSubscriptionInbox, subscriptionLimit, subscriptionsHref, subscriptionUrl, updateSubscriptionInbox} from './lib/subscriptionInbox.js';
import SiteHeader from './components/SiteHeader.vue';
import {importPersonalData, mergePersonalData, normalizePersonalData, readPersonalData} from './lib/personalData.js';
import NtfySettings from './components/NtfySettings.vue';
import {normalizeQuickLinks, quickLinksStorageKey, readQuickLinks, serverQuickLinks} from './lib/quickLinks.js';
import TorrentDropdown from './components/TorrentDropdown.vue';
import {clearImmersiveCache, getImmersiveCacheStats, subscribeImmersiveCache} from './lib/immersiveCache.js';
import {clearImmersiveProgress} from './lib/immersiveProgress.js';
import {favoritesKey, libraryGalleryUrl, readGalleryLibrary, recentReadingKey, saveGalleryFavorites, toggleGalleryFavorite} from './lib/galleryLibrary.js';
import {loadingStyleOptions, normalizeLoadingStyle} from './lib/loadingStyle.js';
import {displayImageUrl, sourceHosts, sourceOrigin, sourceUrl} from './lib/sourceSite.js';
import {createFusionCursor, firstSearchTarget, fusionBaseUrl, isFusionCursor, loadFusionPage, normalizeSiteMode, siteModes} from './lib/fusionSearch.js';
import {privacyMode} from './lib/privacyMode.js';
import {ambientStrengthRange, initializeTheme, themeOptions} from './lib/theme.js';
import {paletteOptions} from './lib/palettes.js';
import {defaultPreferences, defaultSearchDisplay, preferencesKey, searchColumnCounts, searchDisplayKey, searchPageSizes, searchViewValues, normalizeConfiguration, normalizeSearchView, readConfiguration, writeConfiguration} from './lib/configuration.js';

const {settingsOnly} = defineProps({settingsOnly: Boolean});

const comparisonItems = ref([]);
const comparisonOpen = ref(false);
function toggleComparison(item, event) {
  if (event.target.closest('a, button, input, img, [role="button"]')) return;
  const selected = comparisonItems.value.some(entry => entry.url === item.url);
  if (selected) comparisonItems.value = comparisonItems.value.filter(entry => entry.url !== item.url);
  else if (comparisonItems.value.length < 2) comparisonItems.value = [...comparisonItems.value, item];
}
const searchText = ref('');
const similarOrigin = new URLSearchParams(location.search).get('from') === 'similar' && document.referrer.startsWith(`${location.origin}/gallery`);
const similarGallery = (() => { try { const url = libraryGalleryUrl(new URLSearchParams(location.search).get('originGallery') || ''); return url ? new URL(url).pathname : ''; } catch { return ''; } })();
function isSimilarOrigin(item) { try { return similarGallery && new URL(item.url).pathname === similarGallery; } catch { return false; } }
const goBackToGallery = () => window.history.back();
const searchHandoff = ref(null);
const handoffError = ref('');
const quickLinks = ref([]);
const quickLinkDrafts = ref([]);
const quickLinkError = ref('');
const quickLinkMessage = ref('');
const favoriteDrafts = ref([]);
const favoriteError = ref('');
const favoriteMessage = ref('');
const savingSearch = ref(false);
const configurationInput = ref(null);
const configurationBusy = ref(false);
const configurationError = ref('');
const configurationMessage = ref('');
const configurationPreview = shallowRef(null);
const migrationFormat = 'gallery-lens.personal-configuration';
const migrationCategories = {favorites: '画廊跟踪', subscriptions: '订阅规则'};
const settingsCategory = ref('connection');
const settingsQuery = ref('');
const settingsPanels = ref(null);
const settingsSections = [
  { key: 'connection', label: '站点与连接', scope: '全站', icon: 'lock', description: '切换访问站点，或更新浏览器中的 Cookie。' },
  { key: 'appearance', label: '外观与主题', scope: '所有页面', icon: 'image', description: '明暗外观、氛围强度、配色皮肤与加载动画，以及图片隐私模糊。' },
  { key: 'search', label: '搜索与结果', scope: '搜索页', icon: 'search', description: '结果网格、分页方式，以及标签汉化、标签详情与搜索联想。' },
  { key: 'reading', label: '阅读与预载入', scope: '画廊与阅读窗', icon: 'book', description: '目录无缝浏览、悬浮预览来源、阅读进度保护与图片预载入。' },
  { key: 'links', label: '导航与链接', scope: '首页', icon: 'list', description: '管理首页的快捷导航和画廊跟踪。每组单独保存。' },
  { key: 'notify', label: '订阅通知', scope: '订阅', icon: 'bell', description: '配置 ntfy 推送主题与访问令牌；订阅规则在订阅中心管理。' },
  { key: 'data', label: '数据与备份', scope: '本机配置', icon: 'reset', description: '导出或导入个人配置、更新标签数据库，或恢复默认设置。' },
];
const activeSettingsSection = computed(() => settingsSections.find(section => section.key === settingsCategory.value) ?? settingsSections[0]);
/* 设置项索引：只负责「这个名字在哪」，点击后跳到对应菜单并高亮所在分组。 */
const settingsSearchIndex = [
  { label: '访问站点', section: 'connection', anchor: 'site', keywords: 'ex exhentai e-hentai 融合 fusion 站点 源站 域名 切换' },
  { label: '源站个人设置', section: 'connection', anchor: 'site', keywords: 'uconfig' },
  { label: 'Cookie', section: 'connection', anchor: 'cookie', keywords: 'cookie cf_clearance ipb_member_id 登录 凭据 会话' },
  { label: '上手教程', section: 'connection', anchor: 'tools', keywords: '教程 引导 新手 上手 帮助 步骤' },
  { label: '调试控制台', section: 'connection', anchor: 'tools', keywords: '调试 debug 日志 控制台 排查' },
  { label: '外观模式', section: 'appearance', anchor: 'theme', keywords: '主题 浅色 深色 沉浸 暗色 夜间 明暗' },
  { label: '氛围强度', section: 'appearance', anchor: 'theme', keywords: '氛围 强度 渐变 背景 装饰' },
  { label: '配色皮肤', section: 'appearance', anchor: 'palette', keywords: '配色 皮肤 颜色 主题色 调色 色板' },
  { label: '加载动画', section: 'appearance', anchor: 'loading', keywords: '加载 动画 loading 骨架 进度 反馈' },
  { label: '隐私模式', section: 'appearance', anchor: 'privacy', keywords: '隐私 模糊 打码 隐藏 敏感' },
  { label: '每行展示数量', section: 'search', anchor: 'columns', keywords: '网格 列数 每行 排版 结果 缩略图' },
  { label: '手机使用单列大图', section: 'search', anchor: 'columns', keywords: '手机 单列 双列 大图' },
  { label: '每次搜索数量', section: 'search', anchor: 'paging', keywords: '分页 每页 数量 页大小 条数' },
  { label: '自动加载下一页', section: 'search', anchor: 'paging', keywords: '滚动 加载更多 自动 追加 分页' },
  { label: '标签汉化', section: 'search', anchor: 'tags', keywords: '标签 中文 翻译 汉化' },
  { label: '标签详情', section: 'search', anchor: 'tags', keywords: '标签 介绍 说明 悬浮 释义' },
  { label: '搜索联想', section: 'search', anchor: 'tags', keywords: '联想 补全 建议 输入 提示' },
  { label: '相对时间', section: 'search', anchor: 'tags', keywords: '时间 相对 几天前 日期 发布' },
  { label: '无缝浏览', section: 'reading', anchor: 'catalog', keywords: '目录 无缝 滚动 缩略图 连续 加载' },
  { label: '预览图来源', section: 'reading', anchor: 'preview', keywords: '预览 悬浮 缩略图 低保真 清晰度' },
  { label: '保存浏览进度', section: 'reading', anchor: 'reader', keywords: '进度 续读 继续阅读 记录 书签' },
  { label: '图片吸附', section: 'reading', anchor: 'reader', keywords: '吸附 双页 缝隙 间距 贴合' },
  { label: '图片预载入', section: 'reading', anchor: 'reader', keywords: '预载 预加载 缓存 提前 张数' },
  { label: '清理图片缓存', section: 'reading', anchor: 'reader', keywords: '缓存 清理 释放 内存' },
  { label: '快捷导航', section: 'links', anchor: 'quick-links', keywords: '快捷 导航 链接 常用 搜索链接 编辑' },
  { label: '画廊跟踪', section: 'links', anchor: 'favorites', keywords: '画廊跟踪 跟踪 收藏 书签 画廊 保存 管理' },
  { label: 'ntfy 通知', section: 'notify', anchor: 'ntfy', keywords: '通知 推送 摘要 ntfy 订阅 提醒 令牌' },
  { label: '个人配置迁移', section: 'data', anchor: 'migration', keywords: '导出 导入 备份 迁移 恢复 配置文件 json' },
  { label: '标签数据库', section: 'data', anchor: 'tagdb', keywords: '标签 数据库 更新 译名 版本 检查' },
  { label: '恢复默认配置', section: 'data', anchor: 'reset', keywords: '重置 恢复 默认 清空 出厂 危险' },
];
const settingsMatches = computed(() => {
  const query = settingsQuery.value.trim().toLowerCase();
  if (!query) return [];
  const matches = settingsSearchIndex.filter(entry => `${entry.label} ${entry.keywords} ${settingsSectionLabel(entry.section)}`.toLowerCase().includes(query));
  let previous = '';
  /* 连续命中同一个菜单时只标一次所属菜单，避免每行重复同一行小字。 */
  return matches.map(entry => {
    const showSection = entry.section !== previous;
    previous = entry.section;
    return {...entry, showSection};
  });
});
const settingsSectionLabel = key => settingsSections.find(section => section.key === key)?.label ?? '';
let settingsHighlightTimer = 0;
const draggingQuickLink = ref(null);
let quickLinksLoaded = Promise.resolve(true);
let quickLinkDraftId = 0;
let favoriteDraftId = 0;
let quickLinkDragPreview = null;
let quickLinkDragStartY = 0;
let quickLinkDragGrabY = 0;
let quickLinkDragHeight = 0;
let quickLinkDragPointerId = null;
let quickLinkDragList = null;
let quickLinkDragItems = null;
const activeQuickLink = ref('');
const searchSessionKey = 'gallery-lens.search-session';
// 面板收起后仍保留已提交的筛选条件。
const filtersOpen = ref(false);
const filters = reactive({...defaultSearchDisplay.filters});
const view = ref(defaultSearchDisplay.view);
const loading = ref(true);
const result = ref(null);
const failedHeroImages = ref([]);
const heroImage = computed(() => result.value?.items
  .map(item => displayImageUrl(item.image))
  .find(image => image && !failedHeroImages.value.includes(image)) || '');
watch(result, () => { failedHeroImages.value = []; }, {flush: 'sync'});
const tagTranslations = shallowRef({});
const tagDetails = shallowRef({});
const tagSearchIndex = shallowRef([]);
let tagIndexVersion = 0;
let disposed = false;
let tagTextCache = new Map();
const tagPopover = ref(null);
const tagUpdate = reactive({ sha: '', checkedAt: 0, updatedAt: 0, busy: false, message: '', error: '' });
const themeController = initializeTheme();
const preferences = reactive({...defaultPreferences, privacyMode: privacyMode.value, theme: themeController.preference, palette: themeController.palette, ambientStrength: themeController.ambientStrength});
const favorites = ref([]);
const recentReading = ref([]);
const libraryError = ref('');
const favoriteUrls = computed(() => new Set(favorites.value.map(item => item.url)));
const visibleFavorites = computed(() => favorites.value.filter(item => new URL(item.url).origin === sourceOrigin(preferences.useEx)));
const visibleRecentReading = computed(() => preferences.immersiveSaveProgress ? recentReading.value.filter(item =>
  new URL(item.url).origin === sourceOrigin(preferences.useEx) && Number.isSafeInteger(item.page) && item.page > 0 && item.page <= item.total) : []);
const currentSavedSearch = computed(() => {
  if (!requestUrl.value || !result.value || loading.value) return null;
  const target = new URL(firstSearchPage(fusionBaseUrl(requestUrl.value)));
  if (!target.searchParams.has('f_search') && !target.pathname.startsWith('/uploader/')) return null;
  return {url: target.pathname + target.search, label: target.searchParams.get('f_search')?.trim() || activeQuickLink.value || '常用搜索'};
});
const searchMessages = ref(null);
const subscribing = ref(false);
const subscriptions = shallowRef([]);
function refreshSubscriptions() { subscriptions.value = readSubscriptionInbox(localStorage).subscriptions; }
const subscribedSource = computed(() => subscriptions.value.find(item => subscriptionUrl(item.url) === currentSubscription.value)?.url);
const currentSubscription = computed(() => {
  if (!requestUrl.value || !result.value || loading.value) return '';
  const url = subscriptionUrl(fusionBaseUrl(requestUrl.value));
  return url && url !== new URL('/', url).href ? url : '';
});

async function subscribeCurrentSearch() {
  const url = currentSubscription.value;
  if (!url || subscribing.value) return;
  subscribing.value = true;
  try {
    let existing;
    await updateSubscriptionInbox(current => {
      existing = current.subscriptions.find(item => subscriptionUrl(item.url) === url);
      return existing ? null : addSubscriptions(current, [url]);
    });
    refreshSubscriptions();
    searchMessages.value.show('subscribe', existing ? '此搜索已订阅' : '已订阅此搜索');
  } catch (failure) {
    searchMessages.value.show('subscribe', failure.message || '无法添加订阅', 'error');
  } finally { subscribing.value = false; }
}

const isSearchSaved = computed(() => quickLinks.value.some(item => item.url === currentSavedSearch.value?.url));
let externalThemeSnapshot = null;
const unsubscribeTheme = themeController.subscribe((theme, palette, ambientStrength) => {
  if (preferences.theme === theme && preferences.palette === palette && preferences.ambientStrength === ambientStrength) return;
  // A theme received from another tab must not overwrite its other preferences.
  externalThemeSnapshot = JSON.stringify({...preferences, theme, palette, ambientStrength});
  Object.assign(preferences, {theme, palette, ambientStrength});
});
watch(() => preferences.theme, value => themeController.setPreference(value), {flush: 'sync'});
watch(() => preferences.palette, value => themeController.setPalette(value), {flush: 'sync'});
watch(() => preferences.ambientStrength, value => themeController.setAmbientStrength(value), {flush: 'sync'});
watch(() => preferences.privacyMode, value => { privacyMode.value = value; }, {flush: 'sync'});
const immersiveCacheStats = ref(getImmersiveCacheStats());
let unsubscribeImmersiveCache;
const suggestionOpen = ref(false);
const selectedSuggestion = ref(-1);
const searchCaret = ref(0);
const clock = ref(Date.now());
let maintenanceTimer;
let preferencesReady = false;
let searchSessionReady = false;
const tagPopoverElement = ref(null);
function closeTagPopover() { tagPopover.value = null; }
const pageIndex = ref(null);
const firstPageIndex = ref(null);
const pageDirection = ref('next');
const appended = ref(false);
const appendLoading = ref(false);
const appendError = ref('');
const resultsEnd = ref(null);
const resultsList = ref(null);
let visitedSearchPages = [];
let scrollIntentUntil = 0;
let touchY = null;
const error = ref('');
const rawResponse = ref('');
const searchErrorKind = ref('');
const inputError = ref('');
const requestUrl = ref('');
const siteModeLabels = {eh: 'EH', ex: 'EX', fusion: '融合'};
const resultsSiteMode = computed(() => searchHandoff.value ? (searchHandoff.value.hostname === 'exhentai.org' ? 'ex' : 'eh') : normalizeSiteMode(preferences.siteMode, preferences.useEx));
const compactSearch = computed(() => !!requestUrl.value && requestUrl.value !== siteHomeUrl.value);
const expandedShelf = ref('');
const readingByUrl = computed(() => new Map(visibleRecentReading.value.map(item => [item.url, item.page / item.total])));
const headerHidden = ref(false);
let lastScrollTop = 0;
function onSearchScroll() {
  const top = Math.max(0, window.scrollY);
  if (Math.abs(top - lastScrollTop) > 8 || top === 0) {
    headerHidden.value = top > 100 && top > lastScrollTop;
    lastScrollTop = top;
  }
  maybeAppendPage();
}
const cookieConfigured = ref(false);
const cookieDraft = ref('');
const cookieInput = ref(null);
const configError = ref('');
const configMessage = ref('');
const connectionCheck = ref(null);
let connectionController;
const savingCookie = ref(false);
const clearingCookie = ref(false);
const resettingSettings = ref(false);
const resetConfirmation = ref(null);
const resetCountdown = ref(3);
const resetMessage = ref('');
let resetDeadline = 0;
let resetCountdownTimer;
const settingsDialog = ref(null);
const onboardingOpen = ref(false);
const handoffMessage = ref('');
let handoffMessageTimer;
let pendingHandoffText = false;
let pendingHandoffMessage = false;
const fromSubscription = ['subscriptions', 'inbox'].includes(new URLSearchParams(location.search).get('from'));
const previewSourceOptions = [{value: false, label: '缩略图'}, {value: true, label: '低保真图'}];
const searchPageSizeOptions = searchPageSizes.map(value => ({value, label: `${value} 条`}));
const searchColumnOptions = searchColumnCounts.map(value => ({value, label: `${value} 个`}));
// 色卡横向排布五节点，与正文背景使用的 180deg 渐变同色但方向便于对照。
const paletteGradient = option => `linear-gradient(90deg, ${option.stops.join(', ')})`;
const resultsHeading = ref(null);
const searchInput = ref(null);
let searchVersion = 0;
let configVersion = 0;
const postedFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const paginationOptions = [
  { key: 'first', label: '首页', icon: 'first' },
  { key: 'prev', label: '上一页', icon: 'previous' },
  { key: 'next', label: '下一页', icon: 'next' },
  { key: 'last', label: '末页', icon: 'last' },
];
const activeFilterCount = computed(() => [filters.f_sh, filters.f_sto, filters.f_sfl, filters.f_sfu, filters.f_sft,
  filters.f_spf.trim(), filters.f_spt.trim(), filters.f_srdd].filter(Boolean).length);
/** 最低评分：与原站的 f_srdd 取值一一对应，空字符串表示不限。 */
const ratingOptions = [
  { value: '', label: '不限' },
  { value: '2', label: '2★' },
  { value: '3', label: '3★' },
  { value: '4', label: '4★' },
  { value: '5', label: '5★' },
];
const totalPages = computed(() => !searchHandoff.value && result.value?.total
  ? Math.max((pageIndex.value ?? 0) + 1, Math.ceil(result.value.total / preferences.searchPageSize)) : null);
const visiblePages = computed(() => {
  if (pageIndex.value === null) return '–';
  if (appended.value && firstPageIndex.value !== null) return `${firstPageIndex.value + 1}–${pageIndex.value + 1}`;
  return pageIndex.value + 1;
});
const pagePosition = computed(() => {
  if (searchHandoff.value || !result.value?.items.length || !result.value.total || firstPageIndex.value === null) return null;
  const last = !result.value.pages.next;
  const first = !result.value.pages.prev;
  const index = firstPageIndex.value;
  const size = preferences.searchPageSize;
  const start = last && !first
    ? Math.max(0, 100 - result.value.items.length / result.value.total * 100)
    : Math.min(100, index * size / result.value.total * 100);
  const end = last ? 100 : Math.min(100, (index * size + result.value.items.length) / result.value.total * 100);
  return {
    start: Math.round(start * 10) / 10,
    end: Math.round(end * 10) / 10,
    label: appended.value ? `第 ${visiblePages.value} 页` : first ? '首页' : last ? '末页' : `约第 ${index + 1} 页`,
  };
});

function resetFilters() {
  for (const key of ['f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft']) filters[key] = false;
  for (const key of ['f_spf', 'f_spt', 'f_srdd']) filters[key] = '';
  inputError.value = '';
}

const siteHomeUrl = computed(() => `${sourceOrigin(preferences.useEx)}/`);
const sampleSearchHref = computed(() => `/?${new URLSearchParams(preferences.siteMode === 'fusion'
  ? {from: 'connection', site: 'fusion'}
  : {url: buildSearchUrl('landscape', defaultSearchDisplay.filters, preferences.useEx), from: 'connection'})}`);
watch(() => preferences.siteMode, mode => { preferences.useEx = mode === 'ex'; }, {flush: 'sync'});
watch([() => preferences.siteMode, () => preferences.useEx], resetConnectionCheck, {flush: 'sync'});

function tagText(tag) {
  if (!preferences.translateTags) return tag.original;
  const translated = tagTranslations.value[tag.key];
  if (!translated) return tag.original;
  if (!tagTextCache.has(tag.key)) {
    const document = new DOMParser().parseFromString(translated, 'text/html');
    tagTextCache.set(tag.key, document.body.textContent.trim() || tag.original);
  }
  return tagTextCache.get(tag.key);
}

async function enrichPostedTimes(parsed, version, target) {
  const galleries = parsed.items.flatMap((item, index) => {
    const match = item.url && new URL(item.url).pathname.match(/^\/g\/(\d+)\/([a-f0-9]{10})\/?$/i);
    return match ? [{ gid: Number(match[1]), token: match[2], index }] : [];
  });
  for (let offset = 0; offset < galleries.length; offset += 25) {
    if (version !== searchVersion || disposed) return;
    try {
      const batch = galleries.slice(offset, offset + 25);
      const response = await fetch('/api/gallery-posted', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ galleries: batch.map(({ gid, token }) => [gid, token]), userAgent: navigator.userAgent }),
      });
      if (!response.ok) return;
      const { posted } = await response.json();
      if (version !== searchVersion || disposed) return;
      for (const { gid, index } of batch) {
        const timestamp = Number(posted?.[gid]);
        if (!Number.isSafeInteger(timestamp) || timestamp <= 0) continue;
        const parts = Object.fromEntries(postedFormatter.formatToParts(new Date(timestamp * 1000))
          .map(({ type, value }) => [type, value]));
        parsed.items[index].published = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
      }
    } catch { return; }
  }
  if (version === searchVersion && !disposed) {
    parsed.postedEnriched = true;
    searchLoader.update(target, parsed);
  }
}

function plainText(html) {
  const text = String(html || '');
  if (!/[<&]/.test(text)) return text.replace(/\s+/g, ' ').trim();
  return new DOMParser().parseFromString(text, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
}

function applyTagData(data) {
  if (disposed) return;
  tagUpdate.sha = data.sha || '';
  tagUpdate.checkedAt = data.checkedAt || 0;
  tagUpdate.updatedAt = data.updatedAt || 0;
  if (settingsOnly) return;
  tagTranslations.value = data.translations || {};
  tagDetails.value = data.details || {};
  tagTextCache = new Map();
  const version = ++tagIndexVersion;
  tagSearchIndex.value = [];
  void buildTagSearchIndex(tagTranslations.value, {plainText, isCurrent: () => !disposed && version === tagIndexVersion}).then(index => {
    if (index && !disposed && version === tagIndexVersion) tagSearchIndex.value = index;
  });
}

async function updateTagData(force = false) {
  if (tagUpdate.busy) return;
  if (!force && tagUpdate.checkedAt && Date.now() - tagUpdate.checkedAt < preferences.updateHours * 60 * 60 * 1000) return;
  tagUpdate.busy = true;
  tagUpdate.error = '';
  tagUpdate.message = force ? '正在检查更新…' : '正在加载标签数据库…';
  try {
    const data = await refreshTagTranslations({ force });
    applyTagData(data);
    tagUpdate.message = data.changed ? '数据库已更新' : '已是最新版本';
  } catch (failure) {
    tagUpdate.error = failure.message || '更新失败';
    tagUpdate.message = '';
  } finally {
    tagUpdate.busy = false;
  }
}

function relativePublished(published) {
  if (!published || !preferences.relativeTime) return published || '时间未知';
  const date = new Date(published.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return published;
  const minutes = Math.floor((clock.value - date.getTime()) / 60000);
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
  if (!preferences.tagDetails || !tag.key) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const width = Math.min(340, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  const top = rect.bottom + 8 + 280 < window.innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - 280);
  const details = tagDetails.value[tag.key] || {};
  tagPopover.value = {
    key: tag.key,
    name: plainText(tagTranslations.value[tag.key]) || tag.original,
    intro: plainText(details.intro),
    links: tagLinks(details.links),
    style: { left: `${left}px`, top: `${top}px`, width: `${width}px`, maxHeight: `${Math.max(120, window.innerHeight - top - 12)}px` },
  };
}

function closeTagPopoverOnOutsideClick(event) {
  if (tagPopover.value && !tagPopoverElement.value?.contains(event.target) && !event.target.closest?.('.tag-detail-trigger')) {
    tagPopover.value = null;
  }
}

function activeSearchTerm() {
  const before = searchText.value.slice(0, searchCaret.value);
  const segmentStart = Math.max(before.lastIndexOf(';'), before.lastIndexOf(',')) + 1;
  const segment = before.slice(segmentStart);
  const namespaced = /(?:^|\s)([a-z]{1,4}:(?:"[^"]*|[^;]*))$/i.exec(segment);
  const token = namespaced?.[1] || /\S+$/.exec(segment)?.[0] || '';
  const start = before.length - token.length;
  return { start, text: token.replace(/^([a-z]{1,4}):"?/i, '$1:').replace(/^"/, '').trim() };
}

const suggestions = computed(() => {
  if (!preferences.tagSuggestions || !suggestionOpen.value) return [];
  const { text } = activeSearchTerm();
  const query = text.toLowerCase();
  if (query.length < 2) return [];
  const separator = query.indexOf(':');
  const namespace = separator >= 0 ? query.slice(0, separator + 1) : '';
  const needle = separator >= 0 ? query.slice(separator + 1) : query;
  if (!needle) return [];
  const matches = [];
  for (const entry of tagSearchIndex.value) {
    if (namespace && !entry.keyLower.startsWith(namespace)) continue;
    const english = namespace ? entry.keyLower.slice(namespace.length) : entry.keyLower;
    const englishIndex = english.indexOf(needle);
    const chineseIndex = entry.nameLower.indexOf(needle);
    if (englishIndex < 0 && chineseIndex < 0) continue;
    const score = englishIndex === 0 ? 0 : chineseIndex === 0 ? 1 : englishIndex >= 0 ? 2 : 3;
    matches.push({ ...entry, score });
    if (matches.length > 160) {
      matches.sort((a, b) => a.score - b.score || a.key.length - b.key.length);
      matches.length = 40;
    }
  }
  return matches.sort((a, b) => a.score - b.score || a.key.length - b.key.length).slice(0, 8);
});

function highlighted(text, query) {
  const needle = query.toLowerCase();
  const at = text.toLowerCase().indexOf(needle);
  if (!needle || at < 0) return [{ text, match: false }];
  return [
    { text: text.slice(0, at), match: false },
    { text: text.slice(at, at + needle.length), match: true },
    { text: text.slice(at + needle.length), match: false },
  ].filter(part => part.text);
}

function suggestionQuery() {
  const text = activeSearchTerm().text;
  return text.includes(':') ? text.slice(text.indexOf(':') + 1) : text;
}

async function acceptSuggestion(entry) {
  const { start } = activeSearchTerm();
  const colon = entry.key.indexOf(':');
  const replacement = entry.key.includes(' ') && colon >= 0
    ? `${entry.key.slice(0, colon + 1)}"${entry.key.slice(colon + 1)}"`
    : entry.key.includes(' ') ? `"${entry.key}"` : entry.key;
  searchText.value = `${searchText.value.slice(0, start)}${replacement}${searchText.value.slice(searchCaret.value)}`;
  searchCaret.value = start + replacement.length;
  suggestionOpen.value = false;
  await nextTick();
  searchInput.value?.focus();
  searchInput.value?.setSelectionRange(searchCaret.value, searchCaret.value);
}

function searchInputChanged(event) {
  pendingHandoffText = false;
  inputError.value = '';
  searchCaret.value = event.target.selectionStart ?? searchText.value.length;
  suggestionOpen.value = true;
  selectedSuggestion.value = -1;
}

function searchInputKeydown(event) {
  if (!suggestions.value.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    selectedSuggestion.value = (selectedSuggestion.value + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.value.length) % suggestions.value.length;
  } else if (event.key === 'Enter' && selectedSuggestion.value >= 0) {
    event.preventDefault();
    acceptSuggestion(suggestions.value[selectedSuggestion.value]);
  } else if (event.key === 'Escape') {
    suggestionOpen.value = false;
  }
}

watch(preferences, value => {
  if (!preferencesReady) return;
  const snapshot = JSON.stringify(value);
  try { if (snapshot !== externalThemeSnapshot) localStorage.setItem(preferencesKey, snapshot); } catch { /* Settings still work for this session. */ }
  externalThemeSnapshot = null;
  if (!value.tagDetails) tagPopover.value = null;
  if (!value.tagSuggestions) suggestionOpen.value = false;
  if (!settingsOnly && value.autoUpdate) updateTagData();
}, { deep: true });

function saveSearchSession() {
  if (!searchSessionReady) return;
  try {
    const session = {
      searchText: searchText.value,
      filters: { ...filters },
      view: view.value,
      requestUrl: requestUrl.value,
      activeQuickLink: activeQuickLink.value,
      pageIndex: pageIndex.value,
      pageDirection: pageDirection.value,
      searchPageSize: preferences.searchPageSize,
      handoffUrl: searchHandoff.value?.url,
    };
    sessionStorage.setItem(searchSessionKey, JSON.stringify(session));
    history.replaceState({...history.state, gallerySearchSession: session}, '');
  } catch { /* Search remains usable when session storage is unavailable. */ }
}

function leaveSearchResult(event, item) {
  if (!item.url || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  saveSearchSession();
  try {
    const snapshot = {
      scope: localStorage.getItem(galleryCacheScopeKey), requestUrl: requestUrl.value,
      result: result.value, firstPageIndex: firstPageIndex.value, appended: appended.value,
      visited: visitedSearchPages, anchor: item.url,
      offset: event.currentTarget.closest('article').getBoundingClientRect().top,
    };
    const saved = saveSearchReturn(sessionStorage, snapshot);
    history.replaceState({...history.state, gallerySearchReturn: JSON.parse(JSON.stringify(snapshot))}, '');
    if (saved) history.scrollRestoration = 'manual';
  } catch { /* The link remains usable when browser storage is disabled. */ }
}

function refreshLibrary() {
  try {
    favorites.value = readGalleryLibrary(localStorage, favoritesKey);
    recentReading.value = readGalleryLibrary(localStorage, recentReadingKey);
    const stored = JSON.parse(localStorage.getItem(preferencesKey));
    if (typeof stored?.immersiveSaveProgress === 'boolean') preferences.immersiveSaveProgress = stored.immersiveSaveProgress;
    preferences.gallerySeamlessBrowse = typeof stored?.gallerySeamlessBrowse === 'boolean' ? stored.gallerySeamlessBrowse : defaultPreferences.gallerySeamlessBrowse;
  } catch { /* Keep the current preference. */ }
}

function onLibraryStorage(event) {
  if (event.key === inboxKey || event.key === null) refreshSubscriptions();
  if ([null, favoritesKey, recentReadingKey, preferencesKey].includes(event.key)) refreshLibrary();
}

function toggleFavorite(item) {
  libraryError.value = '';
  try { favorites.value = toggleGalleryFavorite(localStorage, item); }
  catch { libraryError.value = '无法保存跟踪项，请检查浏览器存储'; }
}

watch([filters, view], () => {
  if (!searchSessionReady) return;
  try { localStorage.setItem(searchDisplayKey, JSON.stringify({view: view.value, filters: {...filters}})); } catch { /* Display settings remain usable for this session. */ }
}, {deep: true});

watch([searchText, filters, view, requestUrl, activeQuickLink, pageIndex, pageDirection, searchHandoff], saveSearchSession,
  { deep: true });

async function loadConfig() {
  const version = ++configVersion;
  try {
    const response = await fetch('/api/config');
    const data = await response.json();
    if (!disposed && version === configVersion) cookieConfigured.value = Boolean(data.configured);
  } catch {
    if (!disposed && version === configVersion) cookieConfigured.value = false;
  }
}

/** 打开系统配置。首页编辑入口可指定导航与链接中的分组。 */
async function openSettings(target = 'connection', linkGroup = '') {
  const known = settingsSections.some(section => section.key === target);
  settingsCategory.value = known ? target : 'connection';
  settingsQuery.value = '';
  configError.value = '';
  configMessage.value = '';
  cookieDraft.value = '';
  quickLinkError.value = '';
  quickLinkMessage.value = '';
  if (linkGroup === 'quick-links') await quickLinksLoaded;
  quickLinkDrafts.value = quickLinks.value.map(item => ({ ...item, dragId: ++quickLinkDraftId }));
  favoriteError.value = '';
  favoriteMessage.value = '';
  favoriteDrafts.value = favorites.value.map(item => ({ ...item, dragId: ++favoriteDraftId }));
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    if (typeof saved?.immersivePreload === 'boolean') preferences.immersivePreload = saved.immersivePreload;
    if (typeof saved?.gallerySeamlessBrowse === 'boolean') preferences.gallerySeamlessBrowse = saved.gallerySeamlessBrowse;
    if ([10, 20, 40, 60].includes(Number(saved?.immersivePreloadCount))) preferences.immersivePreloadCount = Number(saved.immersivePreloadCount);
    if ([0, 5, 10, 20].includes(Number(saved?.immersivePreloadBeforeCount))) preferences.immersivePreloadBeforeCount = Number(saved.immersivePreloadBeforeCount);
  } catch { /* Keep the current settings if storage is unavailable. */ }
  if (!settingsDialog.value.open) settingsDialog.value.showModal();
  if (linkGroup) {
    await nextTick();
    revealSetting(linkGroup, true);
  }
}

function selectSettingsSection(key) {
  stopItemDrag();
  settingsCategory.value = key;
  settingsQuery.value = '';
  if (settingsPanels.value) settingsPanels.value.scrollTop = 0;
}

/** 从检索结果跳到设置项所在菜单，并短暂高亮该分组。 */
function jumpToSetting(entry) {
  selectSettingsSection(entry.section);
  void nextTick(() => revealSetting(entry.anchor, entry.section === 'links'));
}

function revealSetting(anchor, focusHeading = false) {
  const target = settingsPanels.value?.querySelector(`[data-setting="${anchor}"]`);
  if (!target) return;
  if (focusHeading) target.focus({preventScroll: true});
  target.scrollIntoView({block: focusHeading ? 'start' : 'center'});
  target.classList.remove('is-highlight');
  void target.offsetWidth;
  target.classList.add('is-highlight');
  clearTimeout(settingsHighlightTimer);
  settingsHighlightTimer = window.setTimeout(() => target.classList.remove('is-highlight'), 1600);
}

async function openSettingsSection(section) {
  await openSettings(section === 'ntfy' ? 'notify' : 'connection');
  await nextTick();
  if (settingsPanels.value) settingsPanels.value.scrollTop = 0;
  if (section === 'ntfy') {
    const title = document.getElementById('ntfy-settings-title');
    title?.scrollIntoView({block: 'start'});
    title?.closest('section')?.querySelector('input')?.focus({preventScroll: true});
  }
}

function onSettingsRequest(event) {
  openSettingsSection(event.detail);
}

function onSettingsClose() {
  if (!configurationBusy.value) configurationPreview.value = null;
  stopItemDrag();
  if (settingsOnly) void nextTick(() => window.dispatchEvent(new Event('gallery-lens:settings-changed')));
}

function startOnboarding() {
  if (settingsOnly) {
    location.assign('/?tutorial=1');
    return;
  }
  if (settingsDialog.value.open) settingsDialog.value.close();
  onboardingOpen.value = true;
}

function finishOnboarding() {
  preferences.onboardingSeen = true;
  onboardingOpen.value = false;
}

function configureFromTour() {
  finishOnboarding();
  void openSettings('connection').then(() => cookieInput.value?.focus());
}

const linkSettings = computed(() => [
  {
    key: 'quick-links', formId: 'quick-link-manager', label: '快捷导航', addLabel: '添加链接',
    nameKey: 'label', fieldLabel: '名称', addressExample: '/?f_search=example',
    note: '可粘贴完整链接。访问站点随站点选择切换。',
    empty: '暂无快捷导航，可以添加链接，或在「数据与备份」中导入个人配置。',
    dirty: quickLinkDrafts.value.length !== quickLinks.value.length || quickLinkDrafts.value.some((item, i) =>
      item.label !== quickLinks.value[i].label || item.url !== quickLinks.value[i].url),
    items: quickLinkDrafts.value, error: quickLinkError.value, message: quickLinkMessage.value,
    useSitePrefix: true, save: saveQuickLinks,
  },
  {
    key: 'favorites', formId: 'favorite-manager', label: '画廊跟踪', addLabel: '添加跟踪',
    nameKey: 'title', fieldLabel: '标题', addressExample: 'https://e-hentai.org/g/123456/abcdef/',
    note: '支持路径或完整画廊地址。列表顺序决定首页的跟踪顺序。',
    empty: '暂无跟踪项，可以添加画廊链接，或在搜索结果、画廊详情中收藏。',
    dirty: favoriteDrafts.value.length !== favorites.value.length || favoriteDrafts.value.some((item, i) =>
      item.title !== favorites.value[i].title || item.url !== favorites.value[i].url),
    items: favoriteDrafts.value, error: favoriteError.value, message: favoriteMessage.value,
    useSitePrefix: false, save: saveFavorites,
  },
]);

function closeSettingsOnBackdrop(event) {
  if (event.target !== settingsDialog.value) return;
  const rect = settingsDialog.value.getBoundingClientRect();
  // Pointer capture can target the dialog after dragging; only close outside its bounds.
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
    settingsDialog.value.close();
  }
}

function moveItem(items, from, to) {
  if (from === to || from < 0 || to < 0 || to >= items.length) return;
  items.splice(to, 0, items.splice(from, 1)[0]);
}

async function addManagerItem(event, group) {
  const form = event.currentTarget.form;
  const dragId = group.key === 'favorites' ? ++favoriteDraftId : ++quickLinkDraftId;
  group.items.push({[group.nameKey]: '', url: '', dragId});
  await nextTick();
  form.querySelector('.quick-link-editor:last-child .quick-link-name')?.focus();
}

function startItemDrag(event, items, index) {
  if (event.button !== 0 || draggingQuickLink.value) return;
  const row = event.currentTarget.closest('.quick-link-editor');
  quickLinkDragItems = items;
  quickLinkDragList = row.closest('.quick-link-items');
  draggingQuickLink.value = items[index];
  quickLinkDragPointerId = event.pointerId;
  quickLinkDragStartY = event.clientY;
  const bounds = row.getBoundingClientRect();
  quickLinkDragGrabY = event.clientY - bounds.top;
  quickLinkDragHeight = bounds.height;
  quickLinkDragPreview = row.cloneNode(true);
  const inputs = row.querySelectorAll('input');
  quickLinkDragPreview.querySelectorAll('input').forEach((input, inputIndex) => { input.value = inputs[inputIndex].value; });
  quickLinkDragPreview.classList.remove('is-dragging');
  quickLinkDragPreview.classList.add('quick-link-preview');
  quickLinkDragPreview.inert = true;
  Object.assign(quickLinkDragPreview.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px` });
  settingsDialog.value.appendChild(quickLinkDragPreview);
  settingsDialog.value.setPointerCapture(event.pointerId);
}

function dragItem(event) {
  if (!draggingQuickLink.value || event.pointerId !== quickLinkDragPointerId) return;
  quickLinkDragPreview.style.transform = `translateY(${event.clientY - quickLinkDragStartY}px)`;
  const currentIndex = quickLinkDragItems.indexOf(draggingQuickLink.value);
  const dragCenterY = event.clientY - quickLinkDragGrabY + quickLinkDragHeight / 2 - quickLinkDragList.getBoundingClientRect().top;
  let targetIndex = 0;
  for (const row of quickLinkDragList.children) {
    if (Number(row.dataset.index) !== currentIndex && dragCenterY > row.offsetTop + row.offsetHeight / 2) targetIndex++;
  }
  moveItem(quickLinkDragItems, currentIndex, targetIndex);
}

function stopItemDrag(event) {
  if (event?.pointerId !== undefined && event.pointerId !== quickLinkDragPointerId) return;
  quickLinkDragPreview?.remove();
  quickLinkDragPreview = null;
  draggingQuickLink.value = null;
  quickLinkDragPointerId = null;
  quickLinkDragList = null;
  quickLinkDragItems = null;
}

function saveFavorites() {
  favoriteError.value = '';
  favoriteMessage.value = '';
  try {
    favorites.value = saveGalleryFavorites(localStorage, favoriteDrafts.value);
    favoriteDrafts.value = favorites.value.map(item => ({ ...item, dragId: ++favoriteDraftId }));
    favoriteMessage.value = favorites.value.length ? `已保存 ${favorites.value.length} 个跟踪项` : '跟踪已清空';
  } catch (error) {
    favoriteError.value = error.message;
  }
}

async function saveQuickLinks() {
  quickLinkError.value = '';
  quickLinkMessage.value = '';
  try {
    if (!(await quickLinksLoaded)) throw new Error('快捷导航未能加载，请刷新后重试');
    const links = normalizeQuickLinks(quickLinkDrafts.value);
    await persistQuickLinks(links);
    quickLinkMessage.value = '快捷导航已保存';
  } catch (failure) {
    quickLinkError.value = failure.message || '保存设置失败';
  }
}

async function persistQuickLinks(links) {
  if (serverQuickLinks) {
    const response = await fetch('/api/quick-links', {
      method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(links),
    });
    if (!response.ok) throw new Error((await response.json()).error || '保存设置失败');
  } else localStorage.setItem(quickLinksStorageKey, JSON.stringify(links));
  quickLinks.value = links;
}

async function saveCurrentSearch() {
  const search = currentSavedSearch.value;
  if (!search || isSearchSaved.value || savingSearch.value) return;
  savingSearch.value = true;
  try {
    if (!(await quickLinksLoaded)) throw new Error('快捷导航加载失败，请刷新后重试');
    if (!quickLinks.value.some(item => item.url === search.url)) {
      await persistQuickLinks(normalizeQuickLinks([...quickLinks.value, search]));
    }
    searchMessages.value.show('save-search', '已保存到快捷导航');
  } catch (failure) { searchMessages.value.show('save-search', failure.message || '无法保存搜索', 'error'); }
  finally { savingSearch.value = false; }
}

async function exportConfiguration() {
  if (configurationBusy.value) return;
  configurationBusy.value = true;
  configurationError.value = '';
  configurationMessage.value = '';
  try {
    if (!(await quickLinksLoaded)) throw new Error('快捷导航尚未加载，请刷新后重试');
    await nextTick();
    const config = readConfiguration(localStorage, quickLinks.value, {view: view.value, filters: {...filters}});
    delete config.preferences.onboardingSeen;
    delete config.search.filters;
    const backup = {format: migrationFormat, version: 1, configuration: config, personalData: readPersonalData(localStorage), exportedAt: new Date().toISOString()};
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'app-config.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    configurationMessage.value = '个人配置已导出';
  } catch {
    configurationError.value = '导出失败，请检查快捷导航连接、浏览器存储权限及已保存的配置';
  } finally {
    configurationBusy.value = false;
  }
}

async function importConfiguration(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || configurationBusy.value) return;
  configurationBusy.value = true;
  configurationError.value = '';
  configurationMessage.value = '';
  configurationPreview.value = null;
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('个人配置文件不能超过 25 MB');
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { throw new Error('配置文件不是有效的 JSON'); }
    const combined = parsed?.format === migrationFormat;
    if (combined && parsed.version !== 1) throw new Error('不支持此个人配置文件版本');
    const dataOnly = parsed?.format === 'gallery-lens.personal-data';
    const source = combined ? parsed.configuration : parsed;
    const config = dataOnly ? null : normalizeConfiguration(source?.preferences && source.search
      ? {...source, preferences: {...source.preferences, onboardingSeen: preferences.onboardingSeen},
        search: {...source.search, filters: {...filters}}}
      : source);
    const personal = combined || dataOnly ? normalizePersonalData(combined ? parsed.personalData : parsed) : null;
    const {counts, overLimit} = personal ? mergePersonalData(readPersonalData(localStorage), personal) : {};
    configurationPreview.value = {config, personal, counts, overLimit};
  } catch (failure) {
    configurationError.value = failure.message || '无法读取个人配置';
  } finally { configurationBusy.value = false; }
}

async function persistImportedConfiguration(config) {
  if (!(await quickLinksLoaded)) throw new Error('快捷导航尚未加载，请刷新后重试');
  const previous = readConfiguration(localStorage, quickLinks.value, {view: view.value, filters: {...filters}});
  writeConfiguration(localStorage, config);
  if (serverQuickLinks) {
    try {
      const response = await fetch('/api/quick-links', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(config.quickLinks)});
      if (!response.ok) throw new Error('快捷导航保存失败，配置未导入');
    } catch (failure) {
      writeConfiguration(localStorage, previous);
      throw failure;
    }
  }
}

async function confirmConfigurationImport() {
  if (!configurationPreview.value || configurationBusy.value || resettingSettings.value) return;
  const {config, personal, overLimit} = configurationPreview.value;
  if (overLimit) return;
  configurationBusy.value = true;
  configurationError.value = '';
  try {
    const persistConfig = config ? () => persistImportedConfiguration(config) : undefined;
    const counts = personal ? await importPersonalData(localStorage, personal, persistConfig) : null;
    if (!personal) await persistConfig();
    if (config) {
      Object.assign(preferences, config.preferences);
      quickLinks.value = config.quickLinks;
      quickLinkDrafts.value = config.quickLinks.map(item => ({...item, dragId: ++quickLinkDraftId}));
      view.value = config.search.view;
      Object.assign(filters, config.search.filters);
      quickLinkError.value = '';
      quickLinkMessage.value = '';
    }
    if (personal) {
      window.dispatchEvent(new Event(inboxKey));
      for (const key of [favoritesKey, recentReadingKey, inboxKey]) {
        window.dispatchEvent(new StorageEvent('storage', {key}));
      }
    }
    const added = counts ? Object.values(counts).reduce((sum, item) => sum + item.added, 0) : 0;
    configurationMessage.value = personal
      ? `${config ? '配置已导入，' : ''}新增 ${added} 项个人数据`
      : '配置已导入，画廊偏好将在下次打开画廊时生效';
    configurationPreview.value = null;
  } catch (failure) {
    configurationError.value = failure.message || '导入失败，请检查浏览器存储权限';
  } finally { configurationBusy.value = false; }
}

function resetConnectionCheck() {
  connectionController?.abort();
  connectionController = null;
  connectionCheck.value = null;
}

async function testConnection() {
  resetConnectionCheck();
  const controller = new AbortController();
  connectionController = controller;
  const fusion = preferences.siteMode === 'fusion';
  const site = fusion ? 'E-Hentai 与 ExHentai' : preferences.useEx ? 'ExHentai' : 'E-Hentai';
  connectionCheck.value = {status: 'pending', message: `正在验证 ${site} 的搜索连接…`};
  try {
    const targets = fusion ? [siteHomeUrl.value, `${sourceOrigin(true)}/`] : [siteHomeUrl.value];
    for (const target of targets) {
      await requestSearchPage(target, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      });
      if (controller.signal.aborted) return false;
    }
    connectionCheck.value = {status: 'success', message: `${site} 连接成功，可以开始搜索。`};
    return true;
  } catch (failure) {
    if (controller.signal.aborted) return false;
    const reason = {
      auth: '会话验证失败',
      network: '代理或源站连接失败',
      format: '源站展示格式无法识别',
    }[failure.kind] || '验证失败';
    connectionCheck.value = {status: 'error', message: `${site} ${reason}。${failure.message}`, format: failure.kind === 'format'};
    return false;
  }
}

async function saveCookie() {
  if (!cookieDraft.value.trim()) {
    configError.value = '请输入 Cookie 请求头的值';
    return;
  }
  savingCookie.value = true;
  resetConnectionCheck();
  configError.value = '';
  configMessage.value = '';
  try {
    const response = await fetch('/api/config/cookie', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cookie: cookieDraft.value }),
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Cookie 保存接口返回了非 JSON 响应（HTTP ${response.status}），请检查线上 /api/config/cookie 是否转发到 Node 服务`);
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '保存失败');
    invalidateGalleryDetails();
    ++configVersion;
    ++searchVersion;
    loading.value = false;
    appendLoading.value = false;
    appendError.value = '';
    result.value = null;
    cookieConfigured.value = true;
    cookieDraft.value = '';
    if (await testConnection() && !settingsOnly) {
      void runSearch(requestUrl.value || siteHomeUrl.value, pageIndex.value, {direction: pageDirection.value, force: true});
    }
  } catch (failure) {
    configError.value = failure.message;
  } finally {
    savingCookie.value = false;
  }
}

async function clearCookie() {
  clearingCookie.value = true;
  configError.value = '';
  configMessage.value = '';
  try {
    const response = await fetch('/api/config/cookie', { method: 'DELETE' });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(`Cookie 清理接口返回了非 JSON 响应（HTTP ${response.status}）`);
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '清理失败');
    invalidateGalleryDetails();
    resetConnectionCheck();
    ++configVersion;
    ++searchVersion;
    loading.value = false;
    appendLoading.value = false;
    appendError.value = '';
    cookieConfigured.value = Boolean(data.configured);
    cookieDraft.value = '';
    result.value = null;
    rawResponse.value = '';
    clearImmersiveCache();
    configMessage.value = data.configured ? '浏览器 Cookie 已清理，当前使用本地备用配置' : '浏览器 Cookie 已清理';
    return true;
  } catch (failure) {
    configError.value = failure.message || '清理失败';
    return false;
  } finally {
    clearingCookie.value = false;
  }
}

function closeResetConfirmation() {
  window.clearInterval(resetCountdownTimer);
  resetCountdownTimer = undefined;
  resetDeadline = 0;
}

function requestSettingsReset() {
  if (resettingSettings.value || clearingCookie.value || savingCookie.value) return;
  closeResetConfirmation();
  resetMessage.value = '';
  configError.value = '';
  resetCountdown.value = 3;
  resetDeadline = performance.now() + 3000;
  resetConfirmation.value.showModal();
  resetCountdownTimer = window.setInterval(() => {
    resetCountdown.value = Math.max(0, Math.ceil((resetDeadline - performance.now()) / 1000));
    if (!resetCountdown.value) window.clearInterval(resetCountdownTimer);
  }, 100);
}

async function confirmSettingsReset() {
  if (!resetConfirmation.value?.open || resetCountdown.value > 0 || performance.now() < resetDeadline
      || resettingSettings.value || clearingCookie.value || savingCookie.value) return;
  if (await resetSettings()) {
    resetMessage.value = configMessage.value;
    resetConfirmation.value.close();
  }
}

async function resetSettings() {
  resettingSettings.value = true;
  if (!(await clearCookie())) {
    resettingSettings.value = false;
    return false;
  }
  if (serverQuickLinks) {
    try {
      const response = await fetch('/api/quick-links', { method: 'DELETE' });
      if (!response.ok) throw new Error('清除快捷链接失败');
    } catch {
      configError.value = '清除快捷链接失败，请稍后重试';
      resettingSettings.value = false;
      return false;
    }
  }
  preferencesReady = false;
  Object.assign(preferences, defaultPreferences);
  view.value = defaultSearchDisplay.view;
  Object.assign(filters, defaultSearchDisplay.filters);
  quickLinks.value = [];
  quickLinkDrafts.value = [];
  quickLinkError.value = '';
  quickLinkMessage.value = '';
  clearImmersiveProgress();
  recentReading.value = [];
  clearImmersiveCache();
  await nextTick();
  try {
    for (const key of [preferencesKey, quickLinksStorageKey, 'gallery-lens.search-updates', 'gallery-lens.gallery-page-size', 'gallery-lens.gallery-columns', 'gallery-lens.comments-collapsed', searchDisplayKey]) localStorage.removeItem(key);
  } catch { /* The current page still uses the default settings. */ }
  preferencesReady = true;
  configMessage.value = '已恢复默认配置，并清除浏览器 Cookie 和已保存的浏览进度';
  resettingSettings.value = false;
  return true;
}

const searchLoader = browserSearchResultsLoader(requestSearchPage);

async function runSearch(url, targetIndex = null, options = {}) {
  const {append = false, direction = 'next', force = false} = options;
  if (append && (loading.value || appendLoading.value || !result.value?.pages.next)) return;
  const previous = append ? result.value : null;
  const version = append ? searchVersion : ++searchVersion;
  const isCurrent = () => version === searchVersion && !disposed;
  const handoff = searchHandoff.value;
  const siteMode = handoff ? (handoff.hostname === 'exhentai.org' ? 'ex' : 'eh') : normalizeSiteMode(preferences.siteMode, preferences.useEx);
  const fusion = siteMode === 'fusion';
  const target = fusion ? (isFusionCursor(url) ? url : createFusionCursor(url)) : sourceUrl(url, handoff ? handoff.hostname === 'exhentai.org' : preferences.useEx);
  const size = preferences.searchPageSize;
  const previousSeen = result.value?.seen || [];
  scrollIntentUntil = 0;
  appendLoading.value = append;
  appendError.value = '';
  if (!append) {
    error.value = '';
    rawResponse.value = '';
    searchErrorKind.value = '';
    requestUrl.value = target;
    pageIndex.value = targetIndex;
    pageDirection.value = direction;
    result.value = null;
    appended.value = false;
    firstPageIndex.value = null;
    visitedSearchPages = [];
    if (!target || !cookieConfigured.value) {
      loading.value = false;
      error.value = target ? '请先在系统配置中保存 Cookie' : '请求地址无效';
      if (target) searchErrorKind.value = 'auth';
      return;
    }
    loading.value = true;
  }

  let batch;
  try {
    batch = fusion
      ? await loadFusionPage({loader: searchLoader, url: target, size, direction, force, isCurrent,
        existing: previous?.items, visited: visitedSearchPages,
        seen: direction === 'next' && targetIndex === 0 && !append ? [] : previousSeen})
      : await loadSearchPage(searchLoader, target, {size, direction, force, isCurrent,
        existing: previous?.items, visited: visitedSearchPages, sourcePageOnly: Boolean(handoff)});
    if (!isCurrent()) return;
    if (!batch) {
      if (!append) error.value = '融合搜索请求地址无效';
      return;
    }
    if (append && !batch.items.length) {
      result.value.pages.next = result.value.pages.last = '';
      return;
    }
    const {items, pages, total, approximate, sources} = batch;
    if (handoff && !append && target === handoff.url) {
      if (pendingHandoffText) {
        searchText.value = sources[0].page.searchText ?? searchText.value;
        pendingHandoffText = false;
      }
      if (pendingHandoffMessage) {
        pendingHandoffMessage = false;
        const site = handoff.hostname === 'exhentai.org' ? 'ExHentai' : 'E-Hentai';
        handoffMessage.value = `已从 ${site} 打开搜索结果`;
        handoffMessageTimer = window.setTimeout(() => { handoffMessage.value = ''; }, 3000);
      }
    }
    visitedSearchPages.push(...sources.map(source => source.url));
    pageIndex.value = !pages.prev ? 0 : targetIndex ?? (!pages.next && total ? Math.ceil(total / size) - 1 : null);
    if (previous) {
      previous.pageBreaks ||= {};
      previous.pageBreaks[previous.items.length] = pageIndex.value === null ? '续载结果' : `第 ${pageIndex.value + 1} 页`;
      previous.items.push(...items);
      previous.pages.next = pages.next;
      previous.pages.last = pages.last;
      if (batch.seen) previous.seen = batch.seen;
      appended.value = true;
      requestUrl.value = target;
      pageDirection.value = direction;
    } else {
      firstPageIndex.value = pageIndex.value;
      result.value = {items, pages, total, approximate, seen: batch.seen || []};
    }
  } catch (failure) {
    if (isCurrent()) {
      if (append) {
        appendError.value = failure.message || '请求失败';
        return;
      }
      error.value = failure.message || '请求失败';
      rawResponse.value = failure.rawResponse || '';
      searchErrorKind.value = failure.kind || '';
    }
    return;
  } finally {
    if (isCurrent()) {
      loading.value = false;
      appendLoading.value = false;
    }
  }
  for (const {url: source, page} of batch.sources) {
    if (!isCurrent()) return;
    if (!page.postedEnriched) await enrichPostedTimes(reactive(page), version, source);
  }
}

async function onCacheScopeChange(event) {
  if (event.key !== galleryCacheScopeKey && event.key !== null) return;
  ++searchVersion;
  result.value = null;
  appendLoading.value = false;
  loading.value = true;
  await loadConfig();
  if (!disposed) void runSearch(requestUrl.value || siteHomeUrl.value, pageIndex.value, {direction: pageDirection.value});
}

function goHome() {
  try { sessionStorage.removeItem(searchSessionKey); } catch { /* The in-memory reset below still applies. */ }
  searchText.value = '';
  suggestionOpen.value = false;
  tagPopover.value = null;
  activeQuickLink.value = '';
  clearSearchHandoff();
  filtersOpen.value = false;
  expandedShelf.value = '';
  resetFilters();
  requestUrl.value = '';
  pageIndex.value = 0;
  void runSearch(siteHomeUrl.value, 0);
}

function clearSearchHandoff() {
  pendingHandoffText = pendingHandoffMessage = false;
  handoffMessage.value = '';
  window.clearTimeout(handoffMessageTimer);
  searchHandoff.value = null;
  handoffError.value = '';
  const current = new URL(location.href);
  if (current.searchParams.has('url')) {
    current.searchParams.delete('url');
    history.replaceState(history.state, '', current);
  }
}

function selectResultsSite(mode) {
  if (mode === resultsSiteMode.value) return;
  if (mode !== preferences.siteMode) {
    preferences.siteMode = mode;
    preferences.useEx = mode === 'ex';
    return;
  }
  // 转交站点与偏好不同。切回偏好时不会触发偏好监听器。
  clearSearchHandoff();
  void runSearch(firstSearchTarget(requestUrl.value) || siteHomeUrl.value, 0);
}

function handleHomeClick(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goHome();
}

function isPageReload() {
  try {
    const type = performance.getEntriesByType?.('navigation')?.[0]?.type;
    if (typeof type === 'string') return type === 'reload';
    return performance.navigation?.type === 1;
  } catch { return false; }
}

function submitSearch() {
  pendingHandoffText = pendingHandoffMessage = false;
  inputError.value = '';
  suggestionOpen.value = false;
  tagPopover.value = null;
  activeQuickLink.value = '';
  try {
    const handoff = searchHandoff.value;
    const extras = handoff?.pathname === '/' ? handoff.extras : [];
    filters.advanced = filtersOpen.value || activeFilterCount.value > 0;
    const url = buildSearchUrl(searchText.value, filters, handoff ? handoff.hostname === 'exhentai.org' : preferences.siteMode === 'ex', extras);
    handoffError.value = '';
    filtersOpen.value = false;
    expandedShelf.value = '';
    runSearch(url, 0);
  } catch (failure) {
    if (activeFilterCount.value) filtersOpen.value = true;
    inputError.value = failure.message;
    searchInput.value?.focus();
  }
}

function openQuickLink(item) {
  if (loading.value) return;
  const target = sourceUrl(item.url, preferences.useEx);
  if (!target) return;
  clearSearchHandoff();
  expandedShelf.value = '';
  filtersOpen.value = false;
  activeQuickLink.value = item.label;
  const url = new URL(target);
  runSearch(target, url.searchParams.has('next') || url.searchParams.has('prev') ? null : 0);
}

function navigate(page) {
  const url = result.value?.pages[page];
  if (!url || loading.value || appendLoading.value) return;
  resultsHeading.value?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  const targetIndex = {
    first: 0, last: null,
    prev: firstPageIndex.value === null ? null : Math.max(0, firstPageIndex.value - 1),
    next: pageIndex.value === null ? null : pageIndex.value + 1,
  }[page];
  void runSearch(url, targetIndex, {direction: page === 'first' ? 'next' : page});
}

function appendNextPage() {
  if (!result.value?.pages.next) return;
  void runSearch(result.value.pages.next, pageIndex.value === null ? null : pageIndex.value + 1, {append: true});
}

function maybeAppendPage() {
  if (!preferences.searchAutoLoad || loading.value || appendLoading.value || appendError.value ||
      !result.value?.pages.next || !resultsEnd.value || performance.now() > scrollIntentUntil ||
      document.querySelector('dialog[open]')) return;
  if (resultsEnd.value.getBoundingClientRect().top <= window.innerHeight + 32) appendNextPage();
}

function markDownwardScroll() {
  scrollIntentUntil = performance.now() + 350;
  maybeAppendPage();
}

function onResultsWheel(event) {
  if (event.deltaY > 0 && !event.ctrlKey) markDownwardScroll();
  else scrollIntentUntil = 0;
}

function onResultsTouchStart(event) {
  touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
}

function onResultsTouchMove(event) {
  const y = event.touches.length === 1 ? event.touches[0].clientY : null;
  if (touchY !== null && y !== null && y < touchY) markDownwardScroll();
  else scrollIntentUntil = 0;
  touchY = y;
}

function onResultsScrollKey(event) {
  if (event.defaultPrevented || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey ||
      event.target?.closest?.('input, textarea, select, button, [contenteditable]')) return;
  if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) markDownwardScroll();
  else scrollIntentUntil = 0;
}

onMounted(async () => {
  window.addEventListener('gallery-lens:settings', onSettingsRequest);
  try {
    const saved = JSON.parse(localStorage.getItem(searchDisplayKey));
    const savedView = normalizeSearchView(saved?.view);
    if (searchViewValues.includes(savedView)) view.value = savedView;
    for (const key of Object.keys(filters)) if (typeof saved?.filters?.[key] === typeof filters[key]) filters[key] = saved.filters[key];
  } catch { /* Keep default display settings when storage is unavailable. */ }
  const configRequest = loadConfig();
  quickLinksLoaded = readQuickLinks().then(links => {
    if (!disposed) {
      quickLinks.value = links;
      if (settingsDialog.value?.open) {
        if (quickLinkDragItems === quickLinkDrafts.value) stopItemDrag();
        quickLinkDrafts.value = links.map(item => ({...item, dragId: ++quickLinkDraftId}));
      }
    }
    return true;
  }).catch(() => false);
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    if (saved && typeof saved === 'object') {
      for (const key of ['onboardingSeen', 'mobileSingleColumn', 'searchAutoLoad', 'translateTags', 'tagDetails', 'tagSuggestions', 'relativeTime', 'autoUpdate', 'gallerySeamlessBrowse', 'immersivePreload', 'immersiveSaveProgress', 'immersiveImageSnap', 'useEx', 'privacyMode', 'useLowFidelityPreview']) {
        if (typeof saved[key] === 'boolean') preferences[key] = saved[key];
      }
      if (searchPageSizes.includes(saved.searchPageSize)) preferences.searchPageSize = saved.searchPageSize;
      if (searchColumnCounts.includes(saved.searchColumns)) preferences.searchColumns = saved.searchColumns;
      if ([6, 24, 168].includes(Number(saved.updateHours))) preferences.updateHours = Number(saved.updateHours);
      if ([10, 20, 40, 60].includes(Number(saved.immersivePreloadCount))) preferences.immersivePreloadCount = Number(saved.immersivePreloadCount);
      if ([0, 5, 10, 20].includes(Number(saved.immersivePreloadBeforeCount))) preferences.immersivePreloadBeforeCount = Number(saved.immersivePreloadBeforeCount);
      preferences.siteMode = siteModes.includes(saved.siteMode)
        ? (saved.useEx === true && saved.siteMode === 'eh' ? 'ex' : saved.siteMode)
        : normalizeSiteMode(saved.siteMode, saved.useEx === true);
      preferences.useEx = preferences.siteMode === 'ex';
      preferences.loadingStyle = normalizeLoadingStyle(saved.loadingStyle);
    }
  } catch { /* Keep default preferences when storage is unavailable. */ }
  preferencesReady = true;
  unsubscribeImmersiveCache = subscribeImmersiveCache(stats => { immersiveCacheStats.value = stats; });
  if (settingsOnly) {
    const cached = await readTagCache();
    if (cached) applyTagData(cached);
    return;
  }
  let savedSearchPageSize = defaultPreferences.searchPageSize;
  const pageReload = isPageReload();
  if (pageReload) {
    try { sessionStorage.removeItem(searchSessionKey); } catch { /* The reload still starts from the site home. */ }
  }
  try {
    const saved = pageReload ? null : (history.state?.gallerySearchSession || JSON.parse(sessionStorage.getItem(searchSessionKey)));
    if (saved && typeof saved === 'object') {
      if (typeof saved.searchText === 'string') searchText.value = saved.searchText;
      const savedView = normalizeSearchView(saved.view);
      if (searchViewValues.includes(savedView)) view.value = savedView;
      if (saved.filters && typeof saved.filters === 'object') {
        for (const key of ['advanced', 'f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft']) {
          if (typeof saved.filters[key] === 'boolean') filters[key] = saved.filters[key];
        }
        for (const key of ['f_spf', 'f_spt', 'f_srdd']) {
          if (typeof saved.filters[key] === 'string') filters[key] = saved.filters[key];
        }
      }
      if (isFusionCursor(saved.requestUrl)) requestUrl.value = saved.requestUrl;
      else if (typeof saved.requestUrl === 'string') {
        const url = new URL(saved.requestUrl);
        if (url.protocol === 'https:' && sourceHosts.includes(url.hostname) &&
            (!url.port || url.port === '443') && !url.username && !url.password && !url.hash) requestUrl.value = url.href;
      }
      if (typeof saved.activeQuickLink === 'string') activeQuickLink.value = saved.activeQuickLink;
      if (typeof saved.handoffUrl === 'string') searchHandoff.value = parseSearchHandoff(saved.handoffUrl);
      if (Number.isInteger(saved.pageIndex) && saved.pageIndex >= 0) pageIndex.value = saved.pageIndex;
      if (['next', 'prev', 'last'].includes(saved.pageDirection)) pageDirection.value = saved.pageDirection;
      if (searchPageSizes.includes(saved.searchPageSize)) savedSearchPageSize = saved.searchPageSize;
    }
  } catch { /* Invalid saved state falls back to the default gallery page. */ }
  searchSessionReady = true;
  window.addEventListener('pagehide', saveSearchSession);
  window.addEventListener('pageshow', refreshLibrary);
  window.addEventListener('pageshow', refreshSubscriptions);
  window.addEventListener(inboxKey, refreshSubscriptions);
  refreshSubscriptions();
  window.addEventListener('storage', onLibraryStorage);
  window.addEventListener('storage', onCacheScopeChange);
  window.addEventListener('wheel', onResultsWheel, {passive: true});
  window.addEventListener('scroll', onSearchScroll, {passive: true});
  window.addEventListener('touchstart', onResultsTouchStart, {passive: true});
  window.addEventListener('touchmove', onResultsTouchMove, {passive: true});
  window.addEventListener('keydown', onResultsScrollKey);
  if (requestUrl.value && savedSearchPageSize !== preferences.searchPageSize) {
    requestUrl.value = firstSearchTarget(requestUrl.value);
    pageIndex.value = 0;
    pageDirection.value = 'next';
  }
  watch([() => preferences.siteMode, () => preferences.searchPageSize], async ([mode], [previousMode]) => {
    if (!preferencesReady) return;
    if (mode !== previousMode) clearSearchHandoff();
    const base = fusionBaseUrl(result.value?.pages.first || firstSearchTarget(requestUrl.value) || siteHomeUrl.value);
    const target = sourceUrl(base, preferences.useEx);
    await configRequest;
    if (!disposed && preferencesReady) void runSearch(target, 0);
  });
  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.get('site') === 'fusion') {
    preferences.siteMode = 'fusion';
    preferences.useEx = false;
  }
  const linkedSource = currentUrl.searchParams.get('url');
  const linkedSearch = parseSearchHandoff(linkedSource);
  const returningToSearch = currentUrl.searchParams.get('return') === '1'
    || performance.getEntriesByType?.('navigation')?.[0]?.type === 'back_forward' || performance.navigation?.type === 2;
  let searchReturn = null;
  const resumeTransfer = returningToSearch && linkedSearch && requestUrl.value && searchHandoff.value?.url === linkedSearch.url;
  if (returningToSearch && (!linkedSource || resumeTransfer) && savedSearchPageSize === preferences.searchPageSize) {
    try {
      const scope = localStorage.getItem(galleryCacheScopeKey);
      const snapshot = history.state?.gallerySearchReturn;
      searchReturn = snapshot?.scope === scope && snapshot.requestUrl === requestUrl.value ? snapshot : readSearchReturn(sessionStorage, scope, requestUrl.value);
    }
    catch { /* Resume the last page when storage is unavailable. */ }
  }
  if (linkedSearch && !resumeTransfer) {
    searchHandoff.value = linkedSearch;
    searchText.value = linkedSearch.searchText;
    pendingHandoffText = true;
    pendingHandoffMessage = !returningToSearch && !fromSubscription && !pageReload && !['similar', 'connection'].includes(currentUrl.searchParams.get('from'));
    Object.assign(filters, linkedSearch.filters);
    activeQuickLink.value = '';
    requestUrl.value = linkedSearch.url;
    pageIndex.value = linkedSearch.pageIndex;
    pageDirection.value = linkedSearch.direction;
  } else if (linkedSource && !linkedSearch) {
    handoffError.value = '此源站地址不能作为搜索结果页打开';
    searchHandoff.value = null;
    searchText.value = '';
    Object.assign(filters, defaultSearchDisplay.filters);
    activeQuickLink.value = '';
    requestUrl.value = '';
    pageIndex.value = 0;
    pageDirection.value = 'next';
  }
  refreshLibrary();
  void configRequest.then(async () => {
    if (disposed) return;
    if (!searchReturn || !cookieConfigured.value || requestUrl.value !== searchReturn.requestUrl) {
      void runSearch(requestUrl.value || siteHomeUrl.value, pageIndex.value, {force: pageReload || (pendingHandoffText && !searchText.value), direction: pageDirection.value});
      return;
    }
    firstPageIndex.value = searchReturn.firstPageIndex;
    appended.value = searchReturn.appended;
    visitedSearchPages = searchReturn.visited;
    result.value = searchReturn.result;
    loading.value = false;
    await nextTick();
    requestAnimationFrame(() => {
      const anchor = Array.from(resultsList.value?.children || []).find(item => item.dataset.gallery === searchReturn.anchor);
      if (anchor) anchor.classList.add('returned-card');
      if (anchor) window.scrollBy({top: anchor.getBoundingClientRect().top - searchReturn.offset, behavior: 'instant'});
    });
  });
  if (currentUrl.searchParams.get('settings') === '1') {
    openSettingsSection(currentUrl.searchParams.get('section'));
    currentUrl.searchParams.delete('settings');
    currentUrl.searchParams.delete('section');
  } else if (currentUrl.searchParams.get('tutorial') === '1' || (!preferences.onboardingSeen && !linkedSearch)) {
    startOnboarding();
  }
  currentUrl.searchParams.delete('tutorial');
  currentUrl.searchParams.delete('return');
  currentUrl.searchParams.delete('site');
  if (currentUrl.href !== location.href) {
    window.history.replaceState(window.history.state, '', currentUrl.pathname + currentUrl.search + currentUrl.hash);
  }
  const cached = await readTagCache();
  if (disposed) return;
  if (cached) applyTagData(cached);
  if (preferences.autoUpdate || !cached) updateTagData();
  maintenanceTimer = window.setInterval(() => {
    clock.value = Date.now();
    if (preferences.autoUpdate) updateTagData();
  }, 60000);
  document.addEventListener('pointerdown', closeTagPopoverOnOutsideClick);
  window.addEventListener('resize', closeTagPopover);
});

onUnmounted(() => {
  unsubscribeTheme();
  closeResetConfirmation();
  disposed = true;
  resetConnectionCheck();
  ++searchVersion;
  ++tagIndexVersion;
  unsubscribeImmersiveCache?.();
  window.clearInterval(maintenanceTimer);
  window.clearTimeout(handoffMessageTimer);
  document.removeEventListener('pointerdown', closeTagPopoverOnOutsideClick);
  window.removeEventListener('resize', closeTagPopover);
  window.removeEventListener('gallery-lens:settings', onSettingsRequest);
  window.removeEventListener('pagehide', saveSearchSession);
  window.removeEventListener('pageshow', refreshLibrary);
  window.removeEventListener('pageshow', refreshSubscriptions);
  window.removeEventListener(inboxKey, refreshSubscriptions);
  window.removeEventListener('storage', onLibraryStorage);
  window.removeEventListener('storage', onCacheScopeChange);
  window.removeEventListener('wheel', onResultsWheel);
  window.removeEventListener('scroll', onSearchScroll);
  window.removeEventListener('touchstart', onResultsTouchStart);
  window.removeEventListener('touchmove', onResultsTouchMove);
  window.removeEventListener('keydown', onResultsScrollKey);
});
</script>

<template>
  <div v-if="!settingsOnly" class="app-shell search-shell" :class="{'compact-search': compactSearch, 'single-mobile': preferences.mobileSingleColumn, 'hide-header': headerHidden}">
    <SiteHeader :home-url="siteHomeUrl" :inbox-back="fromSubscription" onboarding @home="handleHomeClick" @settings="openSettings" />

    <main>
      <section class="search-hero" aria-labelledby="search-title">
        <div class="hero-artwork" aria-hidden="true">
          <img v-if="heroImage" :key="heroImage" :src="heroImage" alt="" decoding="async" @error="failedHeroImages.push($event.currentTarget.getAttribute('src'))" />
        </div>
        <div class="hero-heading">
          <h1 id="search-title" class="hero-statement">探索你感兴趣的图库</h1>
          <p class="hero-subtitle">更便捷的 E-Hentai 搜索与浏览体验</p>
        </div>
        <form class="search-form" data-onboarding="search" @submit.prevent="submitSearch">
          <label class="sr-only" for="search-input">搜索内容</label>
          <UiIcon class="search-icon" name="search" :size="20" />
          <input id="search-input" ref="searchInput" v-model="searchText" role="combobox" aria-autocomplete="list" type="text" autocomplete="off" spellcheck="false" :aria-invalid="Boolean(inputError)" :aria-describedby="inputError ? 'search-validation' : undefined" :aria-expanded="Boolean(suggestions.length)" aria-controls="tag-suggestions" placeholder="输入标题、关键词或标签组合…" @input="searchInputChanged" @focus="event => { searchCaret = event.target.selectionStart ?? searchText.length; suggestionOpen = true; }" @click="event => { searchCaret = event.target.selectionStart ?? searchText.length; }" @keydown="searchInputKeydown" @blur="suggestionOpen = false" />
          <div class="search-actions">
            <button aria-label="高级筛选" class="advanced-toggle" type="button" data-onboarding="filters" :aria-expanded="filtersOpen" aria-controls="advanced-panel" @click="filtersOpen = !filtersOpen">
              <UiIcon name="filter" :size="16" /><span class="search-caption">高级筛选</span> <span v-if="activeFilterCount" class="filter-count">{{ activeFilterCount }}</span><UiIcon class="advanced-chevron" :class="{ open: filtersOpen }" name="chevron-down" :size="14" />
            </button>
            <button type="submit" class="primary-button" :disabled="loading" :aria-label="loading ? '搜索中…' : '开始搜索'"><span class="search-caption">{{ loading ? '搜索中…' : '开始搜索' }}</span> <UiIcon name="arrow-right" :size="17" /></button>
          </div>
          <div v-if="suggestions.length" id="tag-suggestions" class="tag-suggestions" role="listbox" aria-label="标签联想">
            <button v-for="(entry, index) in suggestions" :key="entry.key" type="button" role="option" :aria-selected="selectedSuggestion === index" :class="{ selected: selectedSuggestion === index }" @pointerdown.prevent="acceptSuggestion(entry)" @click="suggestionOpen && acceptSuggestion(entry)">
              <span class="suggestion-name"><template v-for="(part, partIndex) in highlighted(entry.name, suggestionQuery())" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
              <span class="suggestion-key"><template v-for="(part, partIndex) in highlighted(entry.key, activeSearchTerm().text)" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
            </button>
          </div>
        </form>
        <p v-if="inputError" id="search-validation" class="search-validation" role="alert"><UiIcon name="alert" :size="15" />{{ inputError }}</p>
        <p v-if="handoffError" class="search-validation" role="alert">{{ handoffError }}</p>
        <div v-show="filtersOpen" id="advanced-panel" class="advanced-panel">
          <div class="filter-bar">
            <span class="filter-bar-title">筛选条件</span>
            <span class="filter-bar-state" :class="{ active: activeFilterCount }" aria-live="polite">{{ activeFilterCount ? `已启用 ${activeFilterCount} 项` : '未启用' }}</span>
            <button class="filter-reset" type="button" :disabled="!activeFilterCount" @click="resetFilters"><UiIcon name="reset" :size="13" />清空</button>
          </div>
          <div class="filter-grid">
            <section class="filter-group">
              <h2><em>01</em>内容条件</h2>
              <label class="check-row"><input v-model="filters.f_sh" type="checkbox" /><span>只显示已删除图库</span></label>
              <label class="check-row"><input v-model="filters.f_sto" type="checkbox" /><span>只显示有种子的图库</span></label>
            </section>
            <section class="filter-group">
              <h2><em>02</em>页数范围</h2>
              <div class="range-field">
                <label><span>最少</span><input v-model="filters.f_spf" type="text" inputmode="numeric" maxlength="4" placeholder="不限" aria-label="最少页数" /></label>
                <span class="range-divider" aria-hidden="true">—</span>
                <label><span>最多</span><input v-model="filters.f_spt" type="text" inputmode="numeric" maxlength="4" placeholder="不限" aria-label="最多页数" /></label>
              </div>
              <p class="filter-hint">同时填写时需相差至少 20 页，最小值不超过最大值的 80%。</p>
            </section>
            <section class="filter-group">
              <h2><em>03</em>最低评分</h2>
              <div class="rating-seg" role="group" aria-label="最低评分">
                <button v-for="option in ratingOptions" :key="option.value" type="button" :aria-pressed="filters.f_srdd === option.value" @click="filters.f_srdd = option.value">{{ option.label }}</button>
              </div>
            </section>
            <section class="filter-group">
              <h2><em>04</em>禁用自定义过滤器</h2>
              <label class="check-row"><input v-model="filters.f_sfl" type="checkbox" /><span>语言</span></label>
              <label class="check-row"><input v-model="filters.f_sfu" type="checkbox" /><span>上传者</span></label>
              <label class="check-row"><input v-model="filters.f_sft" type="checkbox" /><span>标签</span></label>
            </section>
          </div>
        </div>
      </section>

      <div class="search-shelves" data-onboarding="shortcuts">
      <nav class="quick-searches" aria-label="快速导航">
        <button class="shelf-toggle" type="button" :aria-expanded="expandedShelf === 'links'" @click="expandedShelf = expandedShelf === 'links' ? '' : 'links'"><UiIcon name="bookmark" :size="15"/>快速导航<UiIcon name="chevron-down" :size="13"/></button>
        <div class="quick-search-heading">
          <span class="quick-search-label"><UiIcon name="bookmark" :size="15" /> 快速导航</span>
          <button class="quick-search-edit" type="button" @click="openSettings('links', 'quick-links')">编辑</button>
        </div>
        <div class="quick-search-list">
          <button v-for="(item, index) in quickLinks" :key="`${item.url}-${index}`" type="button" :disabled="loading" :title="sourceUrl(item.url, preferences.useEx)" :aria-pressed="activeQuickLink === item.label" @click="openQuickLink(item)">{{ item.label }}<UiIcon name="arrow-right" :size="12" /></button>
          <a v-if="currentSubscription && subscribedSource" class="favorite-link" :href="subscriptionsHref(subscribedSource)"><UiIcon name="bell" :size="13" /> 查看订阅</a>
          <button v-else type="button" class="quick-search-save quick-search-subscribe" :disabled="!currentSubscription || subscribing" @click="subscribeCurrentSearch"><UiIcon name="plus" :size="13" /> 订阅搜索链接</button>
          <button type="button" class="quick-search-save" :disabled="!currentSavedSearch || isSearchSaved || savingSearch" @click="saveCurrentSearch"><UiIcon name="plus" :size="13" /> 保存搜索链接</button>
        </div>
      </nav>

      <nav class="quick-searches favorite-galleries" aria-label="画廊跟踪">
        <button class="shelf-toggle" type="button" :aria-expanded="expandedShelf === 'favorites'" @click="expandedShelf = expandedShelf === 'favorites' ? '' : 'favorites'"><UiIcon name="book" :size="15"/>画廊跟踪<UiIcon name="chevron-down" :size="13"/></button>
        <div class="quick-search-heading">
          <span class="quick-search-label"><UiIcon name="book" :size="15" /> 画廊跟踪</span>
          <button class="quick-search-edit" type="button" @click="openSettings('links', 'favorites')">编辑</button>
        </div>
        <div class="quick-search-list">
          <a v-for="item in visibleFavorites" :key="item.url" class="favorite-link" :href="localGalleryUrl(item.url)" :title="item.title"><span class="favorite-title">{{ item.title }}</span><UiIcon name="arrow-right" :size="12" /></a>
          <button v-if="!visibleFavorites.length" type="button" class="add-gallery quick-search-save" @click="openSettings('links', 'favorites')"><UiIcon name="plus" :size="13"/>添加画廊</button>
          <span v-if="!visibleFavorites.length && favorites.length" class="favorite-empty">另一个站点有 {{ favorites.length }} 个跟踪项</span>
        </div>
      </nav>

      </div>
      <section v-if="visibleRecentReading.length || libraryError" class="results-section personal-library" aria-label="本机书库">
        <div v-if="visibleRecentReading.length">
          <h2>继续阅读</h2>
          <ul><li v-for="item in visibleRecentReading" :key="item.url">
            <a :href="`${localGalleryUrl(item.url)}&read=1`">{{ item.title }}</a><small>第 {{ item.page }} / {{ item.total }} 页</small>
          </li></ul>
        </div>
        <p v-if="libraryError" role="alert">{{ libraryError }}</p>
      </section>

      <section class="results-section" aria-labelledby="results-title" :aria-busy="loading">
        <div v-if="comparisonItems.length" class="compare-actions" role="region" aria-label="画廊对比操作">
          <span>已选择 {{ comparisonItems.length }} / 2 个画廊</span>
          <button type="button" :disabled="comparisonItems.length !== 2" @click="comparisonOpen = true">对比画廊</button>
          <button type="button" @click="comparisonItems = []">清除选择</button>
        </div>
        <div ref="resultsHeading" class="results-heading" data-onboarding="results">
          <div>
            <button v-if="similarOrigin" type="button" class="settings-action-button" @click="goBackToGallery">返回上一画廊</button>
            <div class="results-summary">
              <div>
                <div class="results-title-row">
                  <h2 id="results-title">搜索结果 <span v-if="result?.total != null" class="total-pill">{{ result.approximate ? '约 ' : '' }}{{ result.total.toLocaleString() }} 条</span></h2>
                  <div class="site-choice" role="group" aria-label="访问站点">
                    <button v-for="mode in siteModes" :key="mode" type="button" :aria-pressed="resultsSiteMode === mode" :title="mode === 'fusion' ? '融合 EH 与 EX' : mode === 'ex' ? 'ExHentai' : 'E-Hentai'" @click="selectResultsSite(mode)">{{ siteModeLabels[mode] }}</button>
                  </div>
                </div>
                <small v-if="result" class="page-count"><template v-if="pagePosition && !result.approximate && firstPageIndex * preferences.searchPageSize + result.items.length <= result.total">{{ firstPageIndex * preferences.searchPageSize + 1 }}–{{ firstPageIndex * preferences.searchPageSize + result.items.length }} / {{ result.total }}</template><template v-else>{{ appended ? '已显示' : '本页' }} {{ result.items.length }} 个条目</template><span v-if="activeQuickLink"> · {{ activeQuickLink }}</span></small>
              </div>
            </div>
          </div>
          <nav v-if="result" class="pagination" aria-label="上方分页">
            <button v-for="page in paginationOptions.slice(0, 2)" :key="page.key" type="button" :disabled="loading || appendLoading || !result.pages[page.key]" :aria-label="page.label" :title="page.label" @click="navigate(page.key)"><UiIcon :name="page.icon" :size="15" /></button>
            <span class="pagination-current" aria-live="polite">{{ visiblePages }}<template v-if="totalPages"> / {{ result.approximate ? '约 ' : '' }}{{ totalPages }}</template></span>
            <button v-for="page in paginationOptions.slice(2)" :key="page.key" type="button" :disabled="loading || appendLoading || !result.pages[page.key]" :aria-label="page.label" :title="page.label" @click="navigate(page.key)"><UiIcon :name="page.icon" :size="15" /></button>
          </nav>
          <div class="view-switch" :data-view="view" role="group" aria-label="展示形式">
              <button type="button" :aria-pressed="view === 'thumbnail'" aria-label="缩略图模式" @click="view = 'thumbnail'"><UiIcon name="grid" :size="16" /> <span>缩略图</span></button>
              <button type="button" :aria-pressed="view === 'waterfall'" aria-label="瀑布流模式" @click="view = 'waterfall'"><UiIcon name="columns" :size="17" /> <span>瀑布流</span></button>
              <button type="button" :aria-pressed="view === 'expanded'" aria-label="扩展模式" @click="view = 'expanded'"><UiIcon name="list" :size="17" /> <span>扩展</span></button>
              <button type="button" :aria-pressed="view === 'minimal'" aria-label="最小化模式" @click="view = 'minimal'"><UiIcon name="rows" :size="16" /> <span>最小化</span></button>
          </div>
        </div>
        <div v-if="pagePosition" class="page-position" :title="`${pagePosition.label} · 结果位置约 ${pagePosition.start}%–${pagePosition.end}%（按结果总数估算）`" role="group" :aria-label="`结果位置约 ${pagePosition.start}% 到 ${pagePosition.end}%`">
          <div class="page-position-track" role="progressbar" :aria-valuenow="pagePosition.end" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`约 ${pagePosition.start}% 到 ${pagePosition.end}%`" aria-label="结果位置"><span :style="{ left: `${pagePosition.start}%`, width: `${pagePosition.end - pagePosition.start}%` }"></span></div>
        </div>

        <div v-if="error" class="message error-message" role="alert"><span class="message-icon error-icon"><UiIcon name="alert" :size="25" /></span><strong>暂时无法展示结果</strong><p>{{ error }}</p><details v-if="rawResponse" class="response-source"><summary>查看原始 HTML 响应</summary><textarea readonly :value="rawResponse" aria-label="原始 HTML 响应"></textarea></details><div class="message-actions"><button v-if="searchErrorKind === 'auth'" type="button" @click="openSettings()"><UiIcon name="settings" :size="16" /> 打开系统配置</button><button v-else type="button" @click="runSearch(requestUrl, pageIndex, {force: true, direction: pageDirection})">重试</button><a v-if="searchErrorKind === 'format'" :href="siteHomeUrl" target="_blank" rel="noopener noreferrer">打开源站</a><a href="/debug"><UiIcon name="external" :size="15" /> 前往调试页</a></div></div>
        <SearchSkeleton :single="preferences.mobileSingleColumn" v-if="loading && !result" :view="view" :columns="preferences.searchColumns" :style="{ '--thumb-columns': preferences.searchColumns }"/>
        <div v-else-if="!result && !error" class="message empty-state"><span class="message-icon"><UiIcon name="search" :size="29" /></span><strong>从一次搜索开始</strong><p>输入关键词，按需调整高级筛选，结果会显示在这里</p></div>
        <template v-else-if="result">
          <div v-if="!result.items.length" class="message empty-state"><span class="message-icon"><UiIcon name="search" :size="29" /></span><strong>没有找到匹配的图库</strong><p>换个关键词或放宽筛选条件试试</p></div>
          <div v-else ref="resultsList" class="gallery" :class="view" :style="view === 'thumbnail' ? { '--thumb-columns': preferences.searchColumns } : undefined">
            <div v-if="view === 'minimal'" class="minimal-header" aria-hidden="true"><span>类型</span><span>日期</span><span>评分 / 种子</span><span>标题 / 关键信息</span><span>页数</span></div>
            <template v-for="(item, index) in result.items" :key="item.url || index">
              <div v-if="result.pageBreaks?.[index]" class="search-page-divider" role="separator" :aria-label="result.pageBreaks[index]">{{ result.pageBreaks[index] }}</div>
            <article class="gallery-item" :class="{'compare-selected': comparisonItems.some(entry => entry.url === item.url), 'is-exclusive': item.exclusive}" :data-gallery="item.url" :tabindex="item.url ? 0 : undefined" :aria-label="`画廊 ${item.title}，按回车选择对比`" @click="item.url && toggleComparison(item, $event)" @keydown.enter.self.prevent="item.url && toggleComparison(item, $event)" @keydown.space.self.prevent="item.url && toggleComparison(item, $event)">
              <span v-if="isSimilarOrigin(item)" class="similar-origin-badge">当前画廊</span>
              <template v-if="view === 'minimal'">
                <div class="minimal-category"><span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span></div>
                <time :datetime="item.published.replace(' ', 'T')" :title="item.published" class="minimal-date">{{ relativePublished(item.published) }}</time>
                <div class="minimal-meta"><span v-if="item.ratingPosition" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"
                                                aria-label="站点星级" class="rating-stars"
                                                role="img"></span>
                  <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link" label="种子" :icon-size="13"/>
                  <span v-else class="no-torrent">暂无种子</span></div>
                <div class="minimal-content"><h3 class="item-title"><a :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" :title="item.title" @click="leaveSearchResult($event, item)">{{ item.title }}</a></h3>
                  <div v-if="item.tagGroups.length" class="minimal-tags"><span v-for="group in item.tagGroups" :key="group.label"><b>{{ group.label }}：</b><template
                      v-for="(tag, tagIndex) in group.values" :key="tag.key || tag.original"><button v-if="preferences.tagDetails && tag.key" type="button" class="tag-detail-trigger" :title="tag.key"
                                                                                                     @click="openTagDetails(tag, $event)">{{ tagText(tag) }}</button><span v-else
                                                                                                                                                                           :title="tag.key || tag.original">{{
                      tagText(tag)
                    }}</span><template v-if="tagIndex < group.values.length - 1"> · </template></template></span></div>
                  <div class="minimal-preview" aria-hidden="true"><img v-if="item.image" :src="displayImageUrl(item.image)" alt="" loading="lazy" decoding="async"/><span v-else>无封面</span></div>
                  <button v-if="item.url" type="button" class="gallery-favorite" :aria-label="`收藏：${item.title}`" :aria-pressed="favoriteUrls.has(libraryGalleryUrl(item.url))" @click="toggleFavorite(item)"><UiIcon name="bookmark" :size="15" /></button>
                </div>
                <div class="minimal-pages">{{ item.pages || '页数未知' }}</div>
              </template>
              <template v-else>
                <a class="item-image" :aria-label="`封面：${item.title}`" :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" @click="leaveSearchResult($event, item)">
                <img v-if="view === 'thumbnail' && item.image" class="item-image-matte" :src="displayImageUrl(item.image)" alt="" aria-hidden="true" loading="lazy" decoding="async" />
                <img v-if="item.image" :src="displayImageUrl(item.image)" :alt="item.title" loading="lazy" decoding="async" />
                <span v-else class="missing-image"><UiIcon name="image" :size="24" /> 无封面</span>
                <template v-if="view === 'thumbnail'">
                  <span class="cover-pages">{{ item.pages.match(/^\d+/)?.[0] || '?' }} 页</span>
                  <span v-if="item.ratingPosition" class="cover-rating rating-stars" role="img" aria-label="站点星级" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"></span>
                  <span v-if="item.url && readingByUrl.has(libraryGalleryUrl(item.url))" class="cover-progress" :style="{width: readingByUrl.get(libraryGalleryUrl(item.url)) * 100 + '%'}"></span>
                </template>
              </a>
              <h3 class="item-title"><a :href="item.url ? `${localGalleryUrl(item.url)}&from=search` : undefined" :title="item.title" @click="leaveSearchResult($event, item)">{{ item.title }}</a></h3>
              <div class="item-main"><span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span><span v-if="view !== 'thumbnail' && item.ratingPosition" class="rating-stars" role="img" aria-label="站点星级" :style="{ backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition }"></span><button v-if="item.url" type="button" class="gallery-favorite" :aria-label="`收藏：${item.title}`" :aria-pressed="favoriteUrls.has(libraryGalleryUrl(item.url))" @click="toggleFavorite(item)"><UiIcon name="bookmark" :size="15" /></button></div>
                <div class="item-details">
                  <span v-if="view === 'thumbnail' && item.uploader" class="card-uploader" :title="item.uploader">{{ item.uploader }}</span>
                  <time :datetime="item.published.replace(' ', 'T')" :title="item.published">
                    <UiIcon :size="14" name="calendar"/>
                    {{ view !== 'thumbnail' ? (item.published || '时间未知') : relativePublished(item.published) }}
                  </time>
                  <span v-if="view !== 'thumbnail'" :title="item.pages" class="item-pages"><UiIcon :size="14" name="book"/>{{ item.pages || '页数未知' }}</span>
                  <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link item-torrent" label="种子" title="打开种子" :icon-size="14"/>
                  <span v-else class="no-torrent item-torrent"><UiIcon :size="14" name="download"/>暂无种子</span></div>
              <div class="item-extra"><a v-if="item.uploaderUrl" :href="item.uploaderUrl" target="_blank" rel="noopener noreferrer">上传者：{{ item.uploader }}</a><div v-for="group in item.tagGroups" :key="group.label" class="tag-group"><span>{{ group.label }}</span><div><template v-for="tag in group.values" :key="tag.key || tag.original"><button v-if="preferences.tagDetails && tag.key" type="button" class="tag tag-detail-trigger" :title="tag.key" @click="openTagDetails(tag, $event)">{{ tagText(tag) }}</button><span v-else class="tag" :title="tag.key || tag.original">{{ tagText(tag) }}</span></template></div></div></div>
              </template>
            </article>
            </template>
          </div>
          <div v-if="result.items.length" ref="resultsEnd">
            <p v-if="appendLoading" class="search-loading-note search-page-divider" role="status">正在加载下一页…</p>
            <div v-else-if="appendError" class="search-loading-note">
              <p role="alert">下一页加载失败：{{ appendError }}</p>
              <button type="button" class="settings-action-button" @click="appendNextPage">重试加载</button>
            </div>
            <div v-else-if="!preferences.searchAutoLoad && result.pages.next" class="message-actions">
              <button type="button" @click="appendNextPage">加载更多 <UiIcon name="chevron-down" :size="15" /></button>
            </div>
            <p v-else-if="appended && !result.pages.next" class="search-loading-note" role="status">已到最后一页</p>
          </div>
        </template>
      </section>
    </main>
    <GalleryCompare v-if="comparisonOpen" :items="comparisonItems" @close="comparisonOpen = false" />

    <Teleport to="body">
      <aside v-if="tagPopover" ref="tagPopoverElement" class="tag-detail-popover" :style="tagPopover.style" :aria-label="`${tagPopover.key} 标签详情`">
        <div class="tag-detail-heading"><div><strong>{{ tagPopover.name }}</strong><small>{{ tagPopover.key }}</small></div><button type="button" aria-label="关闭标签详情" @click="tagPopover = null"><UiIcon name="x" :size="16" /></button></div>
        <p>{{ tagPopover.intro || '暂无标签介绍' }}</p>
        <div v-if="tagPopover.links.length" class="tag-detail-links"><a v-for="link in tagPopover.links" :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.label }}<UiIcon name="external" :size="12" /></a></div>
      </aside>
    </Teleport>

    <footer class="site-footer">
      <a href="https://github.com/01Petard/E-Hentai-Fetcher" target="_blank" rel="noopener noreferrer">
        Gallery Lens <span class="footer-dot">·</span> E-Hentai 图库搜索与浏览
      </a>
    </footer>

    <PageMessage ref="searchMessages" />
    <div class="handoff-notification" role="status"><p v-if="handoffMessage"><UiIcon name="check" :size="17" />{{ handoffMessage }}</p></div>
    <OnboardingTour v-if="onboardingOpen" @close="finishOnboarding" @configure="configureFromTour" />
  </div>

    <dialog ref="settingsDialog" class="settings-dialog" aria-labelledby="settings-title" @click="closeSettingsOnBackdrop" @pointermove="dragItem" @pointerup="stopItemDrag" @pointercancel="stopItemDrag" @close="onSettingsClose">
      <div class="dialog-content"><div class="dialog-heading"><h2 id="settings-title">系统配置 <small class="settings-version">v{{ appVersion }}</small></h2><button type="button" class="close-button" aria-label="关闭配置" @click="settingsDialog.close()"><UiIcon name="x" :size="20" /></button></div>
          <div class="settings-layout">
            <nav class="settings-navigation" aria-label="配置分类">
              <div class="settings-nav-search">
                <UiIcon name="search" :size="15" />
                <input v-model="settingsQuery" type="search" aria-label="搜索设置项" placeholder="搜索设置项" autocomplete="off" spellcheck="false" />
                <button v-if="settingsQuery" type="button" aria-label="清空设置搜索" @click="settingsQuery = ''"><UiIcon name="x" :size="13" /></button>
              </div>
              <div v-if="settingsQuery.trim()" class="settings-search-results">
                <p v-if="!settingsMatches.length" class="settings-search-empty">没有匹配的设置项，可以试试「Cookie」「外观」「预载」。</p>
                <template v-for="entry in settingsMatches" :key="`${entry.section}-${entry.anchor}-${entry.label}`">
                  <p v-if="entry.showSection" class="settings-search-group">{{ settingsSectionLabel(entry.section) }}</p>
                  <button type="button" :aria-label="`${entry.label} · ${settingsSectionLabel(entry.section)}`" @click="jumpToSetting(entry)">{{ entry.label }}</button>
                </template>
              </div>
              <select v-if="!settingsQuery.trim()" class="mobile-category" aria-label="选择配置分类" :value="settingsCategory" @change="selectSettingsSection($event.target.value)">
                <option v-for="section in settingsSections" :key="section.key" :value="section.key">{{ section.label }}</option>
              </select>
              <div v-if="!settingsQuery.trim()" class="settings-nav-list">
                <button v-for="section in settingsSections" :key="section.key" type="button" :aria-pressed="settingsCategory === section.key" @click="selectSettingsSection(section.key)">
                  <UiIcon :name="section.icon" :size="18" /><span>{{ section.label }}</span>
                </button>
              </div>
            </nav>
            <div ref="settingsPanels" class="settings-panels">
              <div class="settings-section-heading">
                <div class="settings-section-title"><h3>{{ activeSettingsSection.label }}</h3><span>{{ activeSettingsSection.scope }}</span></div>
                <p class="settings-section-description">{{ activeSettingsSection.description }}</p>
              </div>
              <section v-show="settingsCategory === 'connection'" class="settings-category" aria-label="站点与连接设置">
                <div data-setting="site">
                  <div class="settings-site-row">
                    <div><h4>访问站点</h4><p>优先展示 E-Hentai；融合模式额外补充仅 ExHentai 收录的画廊（带光晕边框）。</p></div>
                    <div class="site-choice settings-site-choice" role="group" aria-label="访问站点">
                      <button v-for="mode in siteModes" :key="mode" type="button" :aria-pressed="preferences.siteMode === mode" :title="mode === 'fusion' ? '融合 EH 与 EX' : mode === 'ex' ? 'ExHentai' : 'E-Hentai'" @click="preferences.siteMode = mode">{{ siteModeLabels[mode] }}</button>
                    </div>
                  </div>
                  <div class="settings-debug-entry" data-setting="tools">
                    <a class="settings-action-button" :href="`${siteHomeUrl}uconfig.php`" target="_blank" rel="noopener noreferrer"><UiIcon name="external" :size="15" /> 源站个人设置</a>
                    <button type="button" class="settings-action-button" :disabled="!cookieConfigured || savingCookie || clearingCookie || connectionCheck?.status === 'pending'" @click="testConnection">测试当前站点</button>
                    <a class="settings-action-button" href="/debug"><UiIcon name="terminal" :size="15" /> 调试控制台</a>
                    <button type="button" class="settings-action-button" @click="startOnboarding"><UiIcon name="book" :size="15" /> 上手教程</button>
                  </div>
                  <div v-if="connectionCheck" class="settings-preference-group">
                    <p :class="connectionCheck.status === 'error' ? 'form-error' : 'settings-message'" :role="connectionCheck.status === 'error' ? 'alert' : 'status'">{{ connectionCheck.message }}</p>
                    <a v-if="connectionCheck.format" class="settings-action-button" :href="siteHomeUrl" target="_blank" rel="noopener noreferrer">打开源站检查 Extended 模式</a>
                    <a v-if="connectionCheck.status === 'success' && !savingCookie && !clearingCookie" class="settings-action-button" :href="sampleSearchHref">试一次搜索</a>
                  </div>
                </div>
                        <section class="cookie-settings" data-setting="cookie" aria-labelledby="cookie-settings-title"><h3 id="cookie-settings-title">Cookie</h3>
        <p>Cookie 仅保存在当前浏览器中。浏览器未保存 Cookie 时，本地服务可从 <code>.env.local</code> 读取备用值。</p>
        <form @submit.prevent="saveCookie"><label for="cookie-value">Cookie 请求头的值</label><textarea id="cookie-value" ref="cookieInput" v-model="cookieDraft" spellcheck="false" autocomplete="off" placeholder="cf_clearance=...; ipb_member_id=...; ipb_pass_hash=..."></textarea><p class="form-hint"><UiIcon name="lock" :size="14" /> 保存后隐藏内容。再次填写会覆盖已有 Cookie。</p><p v-if="cookieDraft.trim()" class="draft-note">有未保存的更改</p><p v-if="configError" class="form-error" role="alert">{{ configError }}</p><p v-else-if="configMessage" class="settings-message" role="status">{{ configMessage }}</p><div class="dialog-actions"><span><span class="status-light" :class="{ active: cookieConfigured }"></span>{{ cookieConfigured ? '已配置' : '尚未配置' }}</span><div><button class="settings-action-button" type="button" :disabled="clearingCookie || savingCookie || !cookieConfigured" @click="clearCookie">{{ clearingCookie ? '清理中…' : '清理 Cookie' }}</button><button class="settings-action-button is-primary" type="submit" :disabled="savingCookie || clearingCookie">{{ savingCookie ? '保存中…' : '保存 Cookie' }}</button></div></div></form>

        </section>
              </section>
              <section v-show="settingsCategory === 'appearance'" class="settings-category" aria-label="外观与主题设置">
                <div class="settings-preference-group" data-setting="theme"><h4>外观模式</h4>
                  <div class="loading-style-setting">
                    <label id="theme-label" for="theme">外观</label>
                    <SettingsSelect v-if="settingsCategory === 'appearance'" id="theme" v-model="preferences.theme" :options="themeOptions" />
                  </div>
                  <p class="settings-detail-note">沉浸模式跟随系统明暗，并增强背景色流。</p>
                  <div class="ambient-strength-setting">
                    <label id="ambient-strength-label" for="ambient-strength">氛围强度</label>
                    <input id="ambient-strength" v-model.number="preferences.ambientStrength" type="range" :min="ambientStrengthRange.min" :max="ambientStrengthRange.max" step="5" :aria-valuetext="`${preferences.ambientStrength}%`" />
                    <output for="ambient-strength">{{ preferences.ambientStrength }}%</output>
                  </div>
                  <p class="settings-detail-note">调节液态背景的可见程度，设为 0% 可关闭。</p>
                </div>
                <div class="settings-preference-group" data-setting="palette"><h4>配色皮肤</h4>
                  <div class="palette-picker" role="radiogroup" aria-label="配色皮肤">
                    <button v-for="option in paletteOptions" :key="option.value" type="button" class="palette-card" :class="{'is-selected': preferences.palette === option.value}" role="radio" :aria-checked="preferences.palette === option.value" @click="preferences.palette = option.value">
                      <span class="palette-strip" :style="{backgroundImage: paletteGradient(option)}" aria-hidden="true"></span>
                      <span class="palette-card-name">{{ option.label }}</span>
                      <span class="palette-card-tone">{{ option.tone }}</span>
                      <UiIcon v-if="preferences.palette === option.value" class="palette-card-check" name="check" :size="14" />
                    </button>
                  </div>
                  <p class="settings-detail-note">石墨灰为默认皮肤。切换皮肤会即时更新界面和站内标识，并随配置一同导出。</p>
                </div>
                <div class="settings-preference-group" data-setting="loading"><h4>加载反馈</h4>          <div class="loading-style-setting">
            <label id="loading-style-label" for="loading-style">加载动画</label>
            <SettingsSelect v-if="settingsCategory === 'appearance'" id="loading-style" v-model="preferences.loadingStyle" :options="loadingStyleOptions" />
          </div>
</div>
                <div class="settings-preference-group" data-setting="privacy"><h4>隐私保护</h4>            <div class="feature-switch-setting">
              <label><input v-model="preferences.privacyMode" type="checkbox" /> 隐私模式</label>
              <span class="setting-hint"><button type="button" aria-label="隐私模式说明" aria-describedby="privacy-mode-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="privacy-mode-hint" class="setting-hint-tooltip" role="tooltip">隐私模式下所有图片默认模糊，悬停 500ms 后显示清晰图片，移开后恢复模糊；悬浮预览额外等待 500ms。</span></span>
            </div>
</div>
              </section>
              <section v-show="settingsCategory === 'search'" class="settings-category" aria-label="搜索与结果设置">
                <div class="settings-preference-group" data-setting="columns">
                  <h4>网格排版</h4>
                  <div class="loading-style-setting">
                    <label id="search-columns-label" for="search-columns">每行展示数量</label>
                    <SettingsSelect v-if="settingsCategory === 'search'" id="search-columns" v-model="preferences.searchColumns" :options="searchColumnOptions" />
                  </div>
                  <div class="feature-switch-setting"><label><input v-model="preferences.mobileSingleColumn" type="checkbox"/> 手机使用单列大图</label></div>
                  <p class="settings-detail-note">缩略图模式每行显示 5–10 个结果，列数会在窄屏自动减少。</p>
                </div>
                <div class="settings-preference-group" data-setting="paging">
                  <h4>结果分页</h4>
                  <div class="loading-style-setting">
                    <label id="search-page-size-label" for="search-page-size">每次搜索数量</label>
                    <SettingsSelect v-if="settingsCategory === 'search'" id="search-page-size" v-model="preferences.searchPageSize" :options="searchPageSizeOptions" />
                  </div>
                  <div class="feature-switch-setting">
                    <label><input v-model="preferences.searchAutoLoad" type="checkbox" aria-describedby="search-auto-load-hint" /> 自动加载下一页</label>
                  </div>
                  <p id="search-auto-load-hint" class="settings-detail-note">在结果底部继续向下滚动时，将下一页追加到当前结果。</p>
                </div>
                <div class="settings-preference-group" data-setting="tags">
                  <h4>标签与结果显示</h4>
                  <div class="feature-switches">
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.translateTags" type="checkbox" /> 标签汉化</label>
                      <span class="setting-hint"><button type="button" aria-label="标签汉化说明" aria-describedby="translate-tags-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="translate-tags-hint" class="setting-hint-tooltip" role="tooltip">将有译名的标签显示为中文，暂无译名时保留原文。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.tagDetails" type="checkbox" /> 标签详情</label>
                      <span class="setting-hint"><button type="button" aria-label="标签详情说明" aria-describedby="tag-details-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="tag-details-hint" class="setting-hint-tooltip" role="tooltip">点击标签可查看介绍和相关链接。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.tagSuggestions" type="checkbox" /> 搜索联想</label>
                      <span class="setting-hint"><button type="button" aria-label="搜索联想说明" aria-describedby="tag-suggestions-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="tag-suggestions-hint" class="setting-hint-tooltip" role="tooltip">输入关键词时推荐匹配的标签，选择后填入搜索框。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.relativeTime" type="checkbox" /> 相对时间</label>
                      <span class="setting-hint"><button type="button" aria-label="相对时间说明" aria-describedby="relative-time-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="relative-time-hint" class="setting-hint-tooltip" role="tooltip">将近期发布时间显示为“几分钟前”“几天前”等，较早的内容显示日期。</span></span>
                    </div>
                  </div>
                </div>
              </section>
              <section v-show="settingsCategory === 'reading'" class="settings-category" aria-label="阅读与预载入设置">
                <div class="settings-preference-group" data-setting="catalog">
                  <h4>图片目录</h4>
                  <div class="feature-switch-setting"><label><input v-model="preferences.gallerySeamlessBrowse" type="checkbox" aria-describedby="gallery-seamless-hint" /> 无缝浏览</label></div>
                  <p id="gallery-seamless-hint" class="settings-detail-note">滚动接近目录末尾时，自动把后续缩略图接到当前网格。</p>
                </div>
                <div class="settings-preference-group" data-setting="preview">
                  <h4>悬浮预览</h4>
                  <div class="loading-style-setting">
                    <div class="feature-switch-setting preview-source-setting">
                      <label id="preview-source-label" for="preview-source">预览图来源</label>
                      <span class="setting-hint"><button type="button" aria-label="预览图来源说明" aria-describedby="preview-source-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="preview-source-hint" class="setting-hint-tooltip" role="tooltip">使用缩略图加载较快，使用低保真图清晰度较高</span></span>
                    </div>
                    <SettingsSelect v-if="settingsCategory === 'reading'" id="preview-source" v-model="preferences.useLowFidelityPreview" :options="previewSourceOptions" />
                  </div>
                  <p class="settings-detail-note">缩略图直接放大页面上已加载的图片；低保真图需从单图页面加载。</p>
                </div>
                <div class="settings-preference-group" data-setting="reader">
                  <h4>阅读与预载入</h4>
                  <div class="immersive-cache-settings">
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.immersiveSaveProgress" type="checkbox"/> 保存浏览进度</label>
                      <span class="setting-hint"><button type="button" aria-label="保存浏览进度说明" aria-describedby="immersive-progress-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-progress-hint" class="setting-hint-tooltip" role="tooltip">将画廊阅读位置保存在本浏览器，下次打开阅读窗时继续阅读。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.immersiveImageSnap" type="checkbox"/> 图片吸附</label>
                      <span class="setting-hint"><button type="button" aria-label="图片吸附说明" aria-describedby="immersive-snap-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-snap-hint" class="setting-hint-tooltip" role="tooltip">双页阅读时让两张图片贴合，消除中间的间隙。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label><input v-model="preferences.immersivePreload" type="checkbox"/> 启用预载入</label>
                      <span class="setting-hint"><button type="button" aria-label="启用预载入说明" aria-describedby="immersive-preload-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-preload-hint" class="setting-hint-tooltip" role="tooltip">提前加载阅读位置前后的预览图，减少翻页等待；会增加网络和内存占用。</span></span>
                    </div>
                    <div class="feature-switch-setting">
                      <label for="immersive-preload-count">向后预载入</label>
                      <span class="setting-hint"><button type="button" aria-label="向后预载入说明" aria-describedby="immersive-preload-after-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-preload-after-hint" class="setting-hint-tooltip" role="tooltip">设置提前加载后续图片的张数，启用预载入后生效。</span></span>
                    </div>
                    <select id="immersive-preload-count" v-model.number="preferences.immersivePreloadCount" :disabled="!preferences.immersivePreload"><option v-for="count in [10, 20, 40, 60]" :key="count" :value="count">{{ count }} 张</option></select>
                    <div class="feature-switch-setting">
                      <label for="immersive-preload-before-count">向前预载入</label>
                      <span class="setting-hint"><button type="button" aria-label="向前预载入说明" aria-describedby="immersive-preload-before-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-preload-before-hint" class="setting-hint-tooltip" role="tooltip">设置提前加载前面图片的张数，方便回看；选择“关闭”则不向前预载入。</span></span>
                    </div>
                    <select id="immersive-preload-before-count" v-model.number="preferences.immersivePreloadBeforeCount" :disabled="!preferences.immersivePreload"><option v-for="count in [0, 5, 10, 20]" :key="count" :value="count">{{ count ? `${count} 张` : '关闭' }}</option></select>
                  </div>
                  <div class="immersive-cache-status">
                    <span>当前页面缓存 {{ immersiveCacheStats.ready }} 张<span v-if="immersiveCacheStats.loading"> · 加载中 {{ immersiveCacheStats.loading }} 张</span></span>
                    <div class="feature-switch-setting">
                      <button class="settings-action-button" type="button" :disabled="!immersiveCacheStats.ready && !immersiveCacheStats.loading" @click="clearImmersiveCache()">清理缓存</button>
                      <span class="setting-hint"><button type="button" aria-label="清理缓存说明" aria-describedby="immersive-cache-hint" @click="$event.currentTarget.focus()" @keydown.esc.stop.prevent="$event.currentTarget.blur()"><UiIcon name="info-circle" :size="15" /></button><span id="immersive-cache-hint" class="setting-hint-tooltip" role="tooltip">释放已预载入的图片缓存并停止正在进行的图片预载入，保留已保存的阅读进度。</span></span>
                    </div>
                  </div>
                  <p class="settings-detail-note">只缓存图片详情页预览图；关闭阅读窗时自动清空。</p>
                </div>
              </section>
              <section v-show="settingsCategory === 'data'" class="settings-category" aria-label="数据与备份设置">
                <div class="settings-preference-group" data-setting="migration">
                  <h4>个人配置迁移</h4>
                  <p class="settings-detail-note">备份使用偏好、快捷导航、画廊跟踪和订阅规则。阅读进度、最近阅读、订阅更新和教程状态留在本机。</p>
                  <div class="configuration-actions">
                    <button class="settings-action-button" type="button" :disabled="configurationBusy || resettingSettings" @click="exportConfiguration">导出</button>
                    <button class="settings-action-button" type="button" :disabled="configurationBusy || resettingSettings" @click="configurationInput.click()">{{ configurationBusy ? '处理中…' : '导入' }}</button>
                  </div>
                  <input ref="configurationInput" class="sr-only" tabindex="-1" type="file" accept=".json,application/json" aria-label="选择个人配置文件" @change="importConfiguration" />
                  <section v-if="configurationPreview" class="personal-data-preview" aria-labelledby="personal-data-preview-title">
                    <h5 id="personal-data-preview-title">导入预览</h5>
                    <p v-if="configurationPreview.config">浏览偏好和快捷导航会替换为备份中的设置。</p>
                    <table v-if="configurationPreview.counts">
                      <thead><tr><th scope="col">数据</th><th scope="col">新增</th><th scope="col">重复</th></tr></thead>
                      <tbody><tr v-for="(label, key) in migrationCategories" :key="key"><th scope="row">{{ label }}</th><td>{{ configurationPreview.counts[key].added }}</td><td>{{ configurationPreview.counts[key].duplicate }}</td></tr></tbody>
                    </table>
                    <p v-if="configurationPreview.overLimit" class="form-error" role="alert">合并后订阅将超过 {{ subscriptionLimit }} 条，请先整理订阅</p>
                    <div class="configuration-actions">
                      <button class="settings-action-button" type="button" :disabled="configurationBusy" @click="configurationPreview = null">取消导入</button>
                      <button class="settings-action-button" type="button" :disabled="configurationBusy || resettingSettings || configurationPreview.overLimit" @click="confirmConfigurationImport">确认导入</button>
                    </div>
                  </section>
                  <p v-if="configurationError" class="form-error" role="alert">{{ configurationError }}</p><p v-else-if="configurationMessage" class="settings-message" role="status">{{ configurationMessage }}</p>
                </div>
                <div class="settings-preference-group settings-tag-maintenance" data-setting="tagdb">          <h4>标签数据库</h4>
          <p>本机缓存标签译名与介绍；自动更新在页面打开期间按设置的间隔检查。</p>
          <div class="tag-update-controls"><label><input v-model="preferences.autoUpdate" type="checkbox" /> 自动更新</label><label for="tag-update-interval">检查间隔</label><select id="tag-update-interval" v-model.number="preferences.updateHours" :disabled="!preferences.autoUpdate"><option :value="6">6 小时</option><option :value="24">24 小时</option><option :value="168">7 天</option></select></div>
          <div class="tag-update-status">
            <div><span>当前版本：{{
                tagUpdate.sha ? tagUpdate.sha.slice(0, 8) : '尚未加载'
              }}</span><span>上次检查：{{ tagUpdate.checkedAt ? new Date(tagUpdate.checkedAt).toLocaleString('zh-CN') : '尚未检查' }}</span></div>
            <button class="settings-action-button" :disabled="tagUpdate.busy" type="button" @click="updateTagData(true)">{{ tagUpdate.busy ? '检查中…' : '检查更新' }}</button>
          </div>
          <p v-if="tagUpdate.error" class="form-error" role="alert">{{ tagUpdate.error }}{{ tagUpdate.sha ? '；已缓存的标签仍可使用' : '；请稍后重试' }}</p><p v-else-if="tagUpdate.message" class="tag-update-message" role="status">{{ tagUpdate.message }}</p>
</div>
                <div class="settings-preference-group settings-danger-zone" data-setting="reset"><h4>恢复默认配置</h4>        <div class="settings-reset"><button class="settings-action-button" type="button" :disabled="resettingSettings || clearingCookie || savingCookie || configurationBusy" @click="requestSettingsReset">{{ resettingSettings ? '恢复中…' : '恢复默认配置' }}</button><span>同时清除浏览器 Cookie、快捷链接及已保存的画廊进度</span></div><p v-if="resetMessage" class="settings-message" role="status">{{ resetMessage }}</p></div>
              </section>
              <section v-show="settingsCategory === 'notify'" class="settings-category" aria-label="订阅通知设置">
                <div data-setting="ntfy"><NtfySettings /></div>
                <div class="settings-preference-group">
                  <h4>订阅规则</h4>
                  <p class="settings-detail-note">订阅的画廊地址、检查频率与新增记录都在订阅中心管理，这里只负责推送方式。</p>
                  <a class="settings-action-button" :href="subscriptionsHref()">打开订阅中心<UiIcon name="arrow-right" :size="14" /></a>
                </div>
              </section>
              <div v-show="settingsCategory === 'links'" class="settings-category">
                <nav class="settings-link-jumps" aria-label="导航与链接分组">
                  <button v-for="group in linkSettings" :key="group.key" type="button" @click="revealSetting(group.key, true)">
                    {{ group.label }}<UiIcon name="chevron-down" :size="13" />
                  </button>
                </nav>
                <form
                  v-for="group in linkSettings" :id="group.formId" :key="group.key"
                  class="quick-link-manager" :aria-label="`${group.label}设置`" @submit.prevent="group.save()"
                >
                  <div class="quick-link-toolbar">
                    <div class="quick-link-title"><h4 :data-setting="group.key" tabindex="-1">{{ group.label }}</h4><span>{{ group.items.length }} 项</span></div>
                    <div>
                      <button class="settings-action-button" type="button" @click="addManagerItem($event, group)"><UiIcon name="plus" />{{ group.addLabel }}</button>
                      <button class="settings-action-button is-primary" type="submit">保存设置</button>
                    </div>
                  </div>
                  <p v-if="group.dirty" class="draft-note">有未保存的更改</p>
                  <p v-if="group.error" class="form-error" role="alert">{{ group.error }}</p>
                  <p v-else-if="group.message" class="settings-message" role="status">{{ group.message }}</p>
                  <p class="quick-link-manager-note">{{ group.note }}</p>
                  <div class="quick-link-scroll">
                    <div v-if="group.items.length" class="link-columns" aria-hidden="true">
                      <span>{{ group.fieldLabel }}</span>
                      <span>画廊地址</span>
                    </div>
                    <TransitionGroup name="quick-link" tag="div" class="quick-link-items">
                      <div v-for="(item, index) in group.items" :key="item.dragId" class="quick-link-editor" :class="{'is-dragging': draggingQuickLink === item}" :data-index="index">
                        <div class="quick-link-row">
                          <button
                            class="quick-link-drag" type="button" :aria-label="`调整第 ${index + 1} 项位置，上下方向键排序`" title="按住拖动调整顺序"
                            @pointerdown.prevent="startItemDrag($event, group.items, index)"
                            @keydown.up.prevent="moveItem(group.items, index, index - 1)"
                            @keydown.down.prevent="moveItem(group.items, index, index + 1)"
                          ><UiIcon name="list" :size="16" /></button>
                          <input v-model="item[group.nameKey]" class="quick-link-name" type="text" :aria-label="`第 ${index + 1} 项${group.fieldLabel}`" :title="item[group.nameKey]" :placeholder="group.fieldLabel" />
                          <div class="quick-link-url">
                            <span class="quick-link-base">{{ group.useSitePrefix ? sourceOrigin(preferences.useEx) : (/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i.exec(item.url)?.[0] || sourceOrigin(preferences.useEx)) }}</span>
                            <input
                              class="quick-link-address" type="text"
                              :value="item.url.replace(/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i, '')"
                              :aria-label="`第 ${index + 1} 项地址`" :title="item.url"
                              :placeholder="group.useSitePrefix ? '/?f_search=example' : '/g/123456/abcdef/'"
                              @input="item.url = group.useSitePrefix || /^https?:\/\//i.test($event.target.value) ? $event.target.value : (/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i.exec(item.url)?.[0] || sourceOrigin(preferences.useEx)) + $event.target.value"
                            />
                          </div>
                          <button class="quick-link-delete" type="button" :aria-label="`删除第 ${index + 1} 项`" @click="group.items.splice(index, 1)"><UiIcon name="x" :size="16" /></button>
                        </div>
                      </div>
                    </TransitionGroup>
                    <p v-if="!group.items.length" class="quick-link-empty">{{ group.empty }}</p>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <div class="settings-save-note"><UiIcon name="check" :size="15" /><span>偏好设置自动保存；Cookie、快捷导航、画廊跟踪与通知设置需单独保存。</span></div>

      </div>
    </dialog>
    <dialog ref="resetConfirmation" class="reset-confirmation-dialog" aria-labelledby="reset-confirmation-title" aria-describedby="reset-confirmation-description" @cancel="event => { if (resettingSettings) event.preventDefault(); }" @close="closeResetConfirmation">
      <h2 id="reset-confirmation-title">恢复默认配置？</h2>
      <p id="reset-confirmation-description">将恢复所有偏好设置，并清除浏览器 Cookie、快捷导航及已保存的画廊阅读进度。</p>
      <p v-if="configError" class="form-error" role="alert">{{ configError }}</p>
      <div class="reset-confirmation-actions">
        <button class="settings-action-button" type="button" autofocus :disabled="resettingSettings" @click="resetConfirmation.close()">取消</button>
        <button class="settings-action-button reset-confirmation-confirm" type="button" :disabled="resetCountdown > 0 || resettingSettings || clearingCookie || savingCookie" @click="confirmSettingsReset">{{ resettingSettings ? '恢复中…' : resetCountdown > 0 ? `确定（${resetCountdown} 秒）` : '确定' }}</button>
      </div>
    </dialog>
</template>

<style scoped>
.settings-version { margin-left: 8px; color: var(--text-secondary); font-size: var(--fs-caption); font-weight: normal; }
.similar-origin-badge { position: absolute; z-index: 3; right: 6px; bottom: 6px; padding: 2px 6px; background: var(--surface); border: 1px solid var(--border); color: var(--text-primary); font-size: var(--fs-caption); }
.compare-actions { position: fixed; z-index: 80; bottom: 24px; left: 50%; transform: translateX(-50%); display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px; background: var(--surface); border: 1px solid var(--border); box-shadow: 0 6px 24px #0004; }
.gallery-item.compare-selected { outline: 2px solid var(--text-accent); outline-offset: -2px; }
.compare-actions button, .compare-select { border: 1px solid var(--border); background: var(--surface); color: var(--text-primary); padding: 5px 10px; cursor: pointer; }
.compare-actions button:disabled, .compare-select:disabled { opacity: .5; cursor: default; }
.compare-select[aria-pressed='true'] { color: var(--text-accent); border-color: currentColor; }
.results-summary { display: flex; align-items: center; gap: var(--space-4); }
.results-summary > div { min-width: 0; }
/* 结果标题行：站点切换紧随结果数量标签，并与其保持同高。 */
.results-title-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); min-width: 0; }
.results-title-row .total-pill { margin: 0; }
.results-title-row .site-choice { height: 24px; padding: 1px; gap: 1px; border-radius: var(--radius-1); }
.results-title-row .site-choice button { height: 20px; min-height: 20px; padding-block: 0; padding-inline: var(--space-2); border-radius: 2px; line-height: 20px; }
.results-ex {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-sans);
  font-weight: var(--weight-semibold);
  cursor: pointer;
}
.results-ex input { margin: 0; accent-color: var(--action-text); cursor: inherit; }
.results-ex:hover:not(:has(:checked)) { background: var(--surface-hover); color: var(--text-accent); }
</style>
