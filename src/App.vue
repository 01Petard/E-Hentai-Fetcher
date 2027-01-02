<!--
  [INPUT]: 使用全站共享状态与页眉。依赖搜索历史、续读卡片、快捷导航更新统计、搜索代理、转交地址、标签数据、浏览器存储和配置浮层事件。
  [OUTPUT]: 编排首页查询、导航新增编号与结果状态，组合搜索框、快速导航、我的收藏和搜索结果组件，并引用全局系统配置浮层。
  [POS]: 首页查询编排层；系统配置由独立全局组件提供。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch} from 'vue';
import {normalizeCategoryMask} from './lib/categoryFilter.js';
import ReadingShelf from './components/ReadingShelf.vue';
import SearchBox from './components/SearchBox.vue';
import {useQuickLinkUpdates, updatesKey} from './lib/quickLinkUpdates.js';
import QuickNavigation from './components/QuickNavigation.vue';
import GalleryTracking from './components/GalleryTracking.vue';
import SearchResults from './components/SearchResults.vue';
import SettingsDialog from './components/SettingsDialog.vue';
import OnboardingTour from './components/OnboardingTour.vue';
import PageMessage from './components/PageMessage.vue';
import SiteHeader from './components/SiteHeader.vue';
import UiIcon from './components/UiIcon.vue';
import {parseSearchHandoff} from './lib/searchHandoff.js';
import {requestSearchPage} from './lib/searchConnection.js';
import {browserSearchResultsLoader, firstSearchPage, loadSearchPage} from './lib/searchResults.js';
import {readSearchReturn, saveSearchReturn} from './lib/searchReturn.js';
import {galleryCacheScopeKey} from './lib/galleryDetails.js';
import {plainText} from './lib/plainText.js';
import {addSubscriptions, inboxKey, readSubscriptionInbox, subscriptionUrl, updateSubscriptionInbox} from './lib/subscriptionInbox.js';
import {displayImageUrl, sourceHosts, sourceUrl} from './lib/sourceSite.js';
import {createFusionCursor, firstSearchTarget, fusionBaseUrl, isFusionCursor, loadFusionPage, normalizeSiteMode, siteLabels} from './lib/fusionSearch.js';
import {favoritesKey, libraryGalleryUrl, recentReadingKey, toggleGalleryFavorite} from './lib/galleryLibrary.js';
import {defaultPreferences, defaultSearchDisplay, searchPageSizes} from './lib/configuration.js';
import {
  cookieConfigured, favorites, filters, loadConfig, onboardingOpen, persistQuickLinks,
  preferences, quickLinks, quickLinksLoaded, refreshLibrary, siteHomeUrl,
  view, visibleFavorites, visibleRecentReading,
} from './lib/appState.js';

const searchText = ref('');
const categoryMask = ref(0);
const similarOrigin = new URLSearchParams(location.search).get('from') === 'similar' && document.referrer.startsWith(`${location.origin}/gallery`);
const similarGallery = (() => { try { const url = libraryGalleryUrl(new URLSearchParams(location.search).get('originGallery') || ''); return url ? new URL(url).pathname : ''; } catch { return ''; } })();
const goBackToGallery = () => window.history.back();
const searchHandoff = ref(null);
const handoffError = ref('');
const activeQuickLink = ref('');
const searchSessionKey = 'gallery-lens.search-session';
// 面板收起后仍保留已提交的筛选条件。
const filtersOpen = ref(false);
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
let disposed = false;
let searchVersion = 0;
const postedFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function onTagData({translations, details, index}) {
  tagTranslations.value = translations;
  tagDetails.value = details;
  tagSearchIndex.value = index;
}

const libraryError = ref('');
const savingSearch = ref(false);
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

async function subscribeCurrentSearch(item) {
  const url = item ? subscriptionUrl(item.url) : currentSubscription.value;
  if (item && !url) { searchMessages.value.show('subscribe','仅支持搜索、标签和上传者链接','error'); return; }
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

const currentSavedSearch = computed(() => {
  if (!requestUrl.value || !result.value || loading.value) return null;
  const target = new URL(firstSearchPage(fusionBaseUrl(requestUrl.value)));
  if (!target.searchParams.has('f_search') && !target.searchParams.has('f_cats') && !/^\/(tag|uploader)\//.test(target.pathname)) return null;
  return {url: target.pathname + target.search, label: target.searchParams.get('f_search')?.trim() || activeQuickLink.value || '常用搜索'};
});
const isSearchSaved = computed(() => quickLinks.value.some(item => item.url === currentSavedSearch.value?.url));

async function saveCurrentSearch(item) {
  const search = item ? {url: new URL(item.url).pathname + new URL(item.url).search, label: parseSearchHandoff(item.url).searchText || '分类搜索'} : currentSavedSearch.value;
  if (!search || savingSearch.value) return;
  savingSearch.value = true;
  try {
    if (!(await quickLinksLoaded)) throw new Error('快捷导航加载失败，请刷新后重试');
    if (!quickLinks.value.some(item => item.url === search.url)) {
      await persistQuickLinks([...quickLinks.value, search]);
    }
    searchMessages.value.show('save-search', '已保存到快捷导航');
  } catch (failure) { searchMessages.value.show('save-search', failure.message || '无法保存搜索', 'error'); }
  finally { savingSearch.value = false; }
}

const searchBox = ref(null);
const searchResults = ref(null);
const settingsDialog = ref(null);
const clock = ref(Date.now());
let maintenanceTimer;
let searchSessionReady = false;
const pageIndex = ref(null);
const firstPageIndex = ref(null);
const pageDirection = ref('next');
const appended = ref(false);
const appendLoading = ref(false);
const appendError = ref('');
let visitedSearchPages = [];
let scrollIntentUntil = 0;
let touchY = null;
const error = ref('');
const rawResponse = ref('');
const searchErrorKind = ref('');
const requestUrl = ref('');
const fusionNotice = ref('');
const resultsSiteMode = computed(() => searchHandoff.value ? (searchHandoff.value.hostname === 'exhentai.org' ? 'ex' : 'eh') : normalizeSiteMode(preferences.siteMode, preferences.useEx));
const compactSearch = computed(() => !!requestUrl.value && requestUrl.value !== siteHomeUrl.value);
const expandedShelf = ref('');
const headerHidden = ref(false);
const dirty = ref(false);
let restoringMode = false;
function restoreQuery(item) {
  clearSearchHandoff();
  const query = parseSearchHandoff(item.url);
  searchText.value = query.searchText;
  categoryMask.value = query.categoryMask;
  Object.assign(filters, query.filters);
  restoringMode = preferences.siteMode !== item.mode;
  preferences.siteMode = item.mode;
  submitSearch(item.url);
}
let lastScrollTop = 0;
function onSearchScroll() {
  const top = Math.max(0, window.scrollY);
  if (Math.abs(top - lastScrollTop) > 8 || top === 0) {
    headerHidden.value = top > 100 && top > lastScrollTop;
    lastScrollTop = top;
  }
  maybeAppendPage();
}
const onboardingOpenFromSettings = onboardingOpen;
const handoffMessage = ref('');
let handoffMessageTimer;
let pendingHandoffText = false;
let pendingHandoffMessage = false;
const fromSubscription = ['subscriptions', 'inbox'].includes(new URLSearchParams(location.search).get('from'));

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

function saveSearchSession() {
  if (!searchSessionReady) return;
  try {
    const session = {
      searchText: searchText.value,
      filters: { ...filters },
      categoryMask: categoryMask.value,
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

function leaveSearchResult(event, item, offset) {
  if (!item.url || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  saveSearchSession();
  try {
    const snapshot = {
      scope: localStorage.getItem(galleryCacheScopeKey), requestUrl: requestUrl.value,
      result: result.value, firstPageIndex: firstPageIndex.value, appended: appended.value,
      visited: visitedSearchPages, anchor: item.url, offset,
    };
    const saved = saveSearchReturn(sessionStorage, snapshot);
    history.replaceState({...history.state, gallerySearchReturn: JSON.parse(JSON.stringify(snapshot))}, '');
    if (saved) history.scrollRestoration = 'manual';
  } catch { /* The link remains usable when browser storage is disabled. */ }
}

function onLibraryStorage(event) {
  if ([null, updatesKey, galleryCacheScopeKey].includes(event.key)) restoreUpdates();
  if (event.key === inboxKey || event.key === null) refreshSubscriptions();
  if ([null, favoritesKey, recentReadingKey].includes(event.key)) refreshLibrary();
}

function toggleFavorite(item) {
  libraryError.value = '';
  try { favorites.value = toggleGalleryFavorite(localStorage, item); }
  catch { libraryError.value = '无法保存收藏项，请检查浏览器存储'; }
}

watch([searchText, categoryMask, filters, view, requestUrl, activeQuickLink, pageIndex, pageDirection, searchHandoff], saveSearchSession,
  { deep: true });

/** 打开系统配置。首页编辑入口可指定导航与链接中的分组。 */
function openSettings(target = 'connection', linkGroup = '') {
  void settingsDialog.value?.show(target, linkGroup);
}

function onSettingsRequest(event) {
  void settingsDialog.value?.openSettingsSection(event.detail);
}

function startOnboarding() {
  settingsDialog.value?.startOnboarding();
}

function finishOnboarding() {
  settingsDialog.value?.finishOnboarding();
}

function configureFromTour() {
  settingsDialog.value?.configureFromTour();
}

const searchLoader = browserSearchResultsLoader(requestSearchPage);
const {ordered: navigationLinks, viewed: markQuickLinkViewed, restore: restoreUpdates} =
  useQuickLinkUpdates(quickLinks, preferences, cookieConfigured, searchLoader, clock);

function onSearchReset({clearRawResponse = false, reload = false} = {}) {
  restoreUpdates();
  ++searchVersion;
  loading.value = false;
  appendLoading.value = false;
  appendError.value = '';
  result.value = null;
  if (clearRawResponse) rawResponse.value = '';
  if (reload) void runSearch(requestUrl.value || siteHomeUrl.value, pageIndex.value, {direction: pageDirection.value, force: true});
}

async function runSearch(url, targetIndex = null, options = {}) {
  const {append = false, direction = 'next', force = false} = options;
  if (append && (loading.value || appendLoading.value || !result.value?.pages.next)) return;
  const previous = append ? result.value : null;
  const appendStart = previous?.items.length ?? 0;
  const version = append ? searchVersion : ++searchVersion;
  const isCurrent = () => version === searchVersion && !disposed;
  const handoff = searchHandoff.value;
  const siteMode = handoff ? (handoff.hostname === 'exhentai.org' ? 'ex' : 'eh') : normalizeSiteMode(preferences.siteMode, preferences.useEx);
  const fusion = siteMode === 'fusion';
  const target = fusion ? (isFusionCursor(url) ? url : createFusionCursor(url)) : sourceUrl(url, handoff ? handoff.hostname === 'exhentai.org' : preferences.useEx);
  const size = preferences.searchPageSize;
  const previousSeen = result.value?.seen || [];
  const seen = direction === 'next' && targetIndex === 0 && !append ? [] : previousSeen;
  scrollIntentUntil = 0;
  appendLoading.value = append;
  appendError.value = '';
  if (!append) {
    error.value = '';
    rawResponse.value = '';
    searchErrorKind.value = '';
    fusionNotice.value = '';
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

  const enrichedSources = new Set();
  const enrichments = [];
  let handoffApplied = false;
  const applyBatch = (incoming, {partial = false} = {}) => {
    if (!isCurrent() || !incoming) return;
    const {items, pages, total, approximate, sources, fallback, fallbackSite, fallbackReason, fallbackUrl} = incoming;
    fusionNotice.value = fallback ? `${fallbackReason}，已回退到 ${siteLabels[fallbackSite]} 单站结果` : '';
    if (append && !partial && !items.length) {
      result.value.pages.next = result.value.pages.last = '';
      return;
    }
    for (const {url: source, page} of sources) {
      if (!visitedSearchPages.includes(source)) visitedSearchPages.push(source);
      if (!enrichedSources.has(source)) {
        enrichedSources.add(source);
        if (!page.postedEnriched) enrichments.push(enrichPostedTimes(reactive(page), version, source));
      }
    }
    if (handoff && !append && !handoffApplied && target === handoff.url && sources.length) {
      handoffApplied = true;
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
    pageIndex.value = !pages.prev ? 0 : targetIndex ?? (!pages.next && total ? Math.ceil(total / size) - 1 : null);
    const stats = fusion ? sources.map(({url, page}) => ({site: new URL(url).hostname, ids: page.items.map(item => item.url?.match(/\/g\/(\d+)\//)?.[1]).filter(Boolean)})) : null;
    if (previous) {
      previous.stats = stats;
      previous.pageBreaks ||= {};
      delete previous.pageBreaks[appendStart];
      previous.items.length = appendStart;
      if (!partial && items.length) {
        previous.pageBreaks[appendStart] = pageIndex.value === null ? '续载结果' : `第 ${pageIndex.value + 1} 页`;
      }
      previous.items.push(...items);
      previous.pages.next = pages.next;
      previous.pages.last = pages.last;
      if (incoming.seen) previous.seen = incoming.seen;
      appended.value = true;
    } else {
      firstPageIndex.value = pageIndex.value;
      result.value = {items, pages, total, approximate, stats, newIds: options.newIds, seen: incoming.seen || []};
    }
    requestUrl.value = fallbackUrl || target;
    pageDirection.value = direction;
    error.value = '';
    searchErrorKind.value = '';
    if (!partial) {
      loading.value = false;
      appendLoading.value = false;
    }
  };

  let batch;
  try {
    batch = fusion
      ? await loadFusionPage({
        loader: searchLoader, url: target, size, direction, force, isCurrent,
        existing: previous?.items, visited: visitedSearchPages, seen,
        onProgress: partial => applyBatch(partial, {partial: true}),
      })
      : await loadSearchPage(searchLoader, target, {size, direction, force, isCurrent,
        existing: previous?.items, visited: visitedSearchPages, sourcePageOnly: Boolean(handoff)});
    if (!isCurrent()) return;
    if (!batch) {
      if (!append) error.value = '融合搜索请求地址无效';
      return;
    }
    applyBatch(batch);
    if (preferences.quickLinkSmartSort && !append && !batch.fallback && direction === 'next') {
      const newIds = markQuickLinkViewed(fusionBaseUrl(target), siteMode, batch.sources);
      if (newIds?.length) result.value.newIds = [...new Set([...(options.newIds || []), ...newIds])];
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
  await Promise.all(enrichments);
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
  searchBox.value?.closeSuggestions();
  searchResults.value?.closeTagPopover();
  activeQuickLink.value = '';
  clearSearchHandoff();
  filtersOpen.value = false;
  expandedShelf.value = '';
  searchBox.value?.resetFilters();
  nextTick(() => searchBox.value?.commit());
  categoryMask.value = 0;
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

function submitSearch(url) {
  nextTick(() => searchBox.value?.commit());
  window.scrollTo({top:0, behavior:'instant'});
  pendingHandoffText = pendingHandoffMessage = false;
  searchResults.value?.closeTagPopover();
  activeQuickLink.value = '';
  handoffError.value = '';
  filtersOpen.value = false;
  expandedShelf.value = '';
  runSearch(url, 0);
}

function openQuickLink(item) {
  if (loading.value) return;
  const target = sourceUrl(item.url, preferences.useEx);
  if (!target) return;
  clearSearchHandoff();
  expandedShelf.value = '';
  filtersOpen.value = false;
  activeQuickLink.value = item.label;
  const query = parseSearchHandoff(target);
  if (query) {
    searchText.value = query.searchText;
    categoryMask.value = query.categoryMask;
    Object.assign(filters, query.filters);
    nextTick(() => searchBox.value?.commit());
  }
  const url = new URL(target);
  runSearch(target, url.searchParams.has('next') || url.searchParams.has('prev') ? null : 0);
}

function navigate(page) {
  const url = result.value?.pages[page];
  if (!url || loading.value || appendLoading.value) return;
  searchResults.value?.scrollToHeading();
  const targetIndex = {
    first: 0, last: null,
    prev: firstPageIndex.value === null ? null : Math.max(0, firstPageIndex.value - 1),
    next: pageIndex.value === null ? null : pageIndex.value + 1,
  }[page];
  void runSearch(url, targetIndex, {direction: page === 'first' ? 'next' : page, newIds: result.value.newIds});
}

function appendNextPage() {
  if (!result.value?.pages.next) return;
  void runSearch(result.value.pages.next, pageIndex.value === null ? null : pageIndex.value + 1, {append: true});
}

function maybeAppendPage() {
  if (!preferences.searchAutoLoad || loading.value || appendLoading.value || appendError.value ||
      !result.value?.pages.next || performance.now() > scrollIntentUntil ||
      document.querySelector('dialog[open]')) return;
  const endTop = searchResults.value?.endTop();
  if (endTop != null && endTop <= window.innerHeight + 32) appendNextPage();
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
  const configRequest = loadConfig();
  let savedSearchPageSize = defaultPreferences.searchPageSize;
  const pageReload = isPageReload();
  if (pageReload) {
    try { sessionStorage.removeItem(searchSessionKey); } catch { /* The reload still starts from the site home. */ }
  }
  try {
    const saved = pageReload ? null : (history.state?.gallerySearchSession || JSON.parse(sessionStorage.getItem(searchSessionKey)));
    if (saved && typeof saved === 'object') {
      if (typeof saved.searchText === 'string') searchText.value = saved.searchText;
      if (Number.isSafeInteger(saved.categoryMask)) categoryMask.value = normalizeCategoryMask(saved.categoryMask);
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
  window.addEventListener('gallery-lens:settings', onSettingsRequest);
  if (requestUrl.value && savedSearchPageSize !== preferences.searchPageSize) {
    requestUrl.value = firstSearchTarget(requestUrl.value);
    pageIndex.value = 0;
    pageDirection.value = 'next';
  }
  watch([() => preferences.siteMode, () => preferences.searchPageSize], async ([mode], [previousMode]) => {
    if (restoringMode) { restoringMode = false; return; }
    const base = fusionBaseUrl(result.value?.pages.first || firstSearchTarget(requestUrl.value) || siteHomeUrl.value);
    const target = sourceUrl(base, preferences.useEx);
    await configRequest;
    if (mode !== previousMode) clearSearchHandoff();
    if (!disposed) void runSearch(target, 0);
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
    categoryMask.value = linkedSearch.categoryMask;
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
    categoryMask.value = 0;
    Object.assign(filters, defaultSearchDisplay.filters);
    activeQuickLink.value = '';
    requestUrl.value = '';
    pageIndex.value = 0;
    pageDirection.value = 'next';
  }
  refreshLibrary();
  nextTick(() => searchBox.value?.commit());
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
      const anchor = searchResults.value?.findGalleryElement(searchReturn.anchor);
      if (anchor) anchor.classList.add('returned-card');
      if (anchor) window.scrollBy({top: anchor.getBoundingClientRect().top - searchReturn.offset, behavior: 'instant'});
    });
  });
  if (currentUrl.searchParams.get('settings') === '1') {
    void settingsDialog.value?.openSettingsSection(currentUrl.searchParams.get('section'));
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
  maintenanceTimer = window.setInterval(() => { clock.value = Date.now(); }, 60000);
});

onUnmounted(() => {
  disposed = true;
  ++searchVersion;
  window.clearInterval(maintenanceTimer);
  window.clearTimeout(handoffMessageTimer);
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
  window.removeEventListener('gallery-lens:settings', onSettingsRequest);
});
</script>

<template>
  <div class="app-shell search-shell" :class="{'compact-search': compactSearch, 'single-mobile': preferences.mobileSingleColumn, 'hide-header': headerHidden}">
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
        <SearchBox ref="searchBox" :mode="resultsSiteMode" @restore="restoreQuery" @save="saveCurrentSearch" @subscribe="subscribeCurrentSearch" @dirty="dirty = $event" v-model:query="searchText" v-model:expanded="filtersOpen" :filters="filters"
                   :category-mask="categoryMask" @update:category-mask="categoryMask = $event"
                   :tag-index="tagSearchIndex" :tag-suggestions="preferences.tagSuggestions"
                   :use-ex="handoff ? handoff.hostname === 'exhentai.org' : preferences.siteMode === 'ex'"
                   :extra-parameters="handoff?.pathname === '/' ? handoff.extras : []"
                   :loading="loading" onboarding @input="pendingHandoffText = false" @submit="submitSearch" />
        <p v-if="handoffError" class="search-validation" role="alert">{{ handoffError }}</p>
      </section>

      <div class="search-shelves" data-onboarding="shortcuts">
        <QuickNavigation :links="navigationLinks" :loading="loading" :active-link="activeQuickLink" :use-ex="preferences.useEx"
                         :current-subscription="currentSubscription" :subscribed-source="subscribedSource"
                         :current-saved-search="currentSavedSearch" :is-search-saved="isSearchSaved"
                         :saving-search="savingSearch" :subscribing="subscribing" :expanded="expandedShelf === 'links'"
                         @update:expanded="expandedShelf = $event ? 'links' : ''" @edit="openSettings('links', 'quick-links')"
                         @select="openQuickLink" @subscribe="subscribeCurrentSearch" @save="saveCurrentSearch" />
        <GalleryTracking :favorites="favorites" :visible-favorites="visibleFavorites" :expanded="expandedShelf === 'favorites'"
                         @update:expanded="expandedShelf = $event ? 'favorites' : ''" @edit="openSettings('links', 'favorites')" />
      </div>
      <ReadingShelf :items="visibleRecentReading" :error="libraryError" />
      <SearchResults ref="searchResults" :dirty="dirty" :filters="filters" :category-mask="categoryMask"
                     @resubmit="searchBox.submit()" @relax="searchBox.relax($event)" @tag="(key, action) => searchBox.tag(key, action)"
                     @notify="(message, type) => searchMessages.show('tag', message, type)" v-model:view="view" :result="result" :loading="loading" :preferences="preferences"
                     :error="error" :raw-response="rawResponse" :search-error-kind="searchErrorKind"
                     :handoff="Boolean(searchHandoff)" :page-index="pageIndex" :first-page-index="firstPageIndex"
                     :page-direction="pageDirection" :appended="appended" :append-loading="appendLoading"
                     :append-error="appendError" :results-site-mode="resultsSiteMode" :fusion-notice="fusionNotice" :active-quick-link="activeQuickLink"
                     :site-home-url="siteHomeUrl" :similar-origin="similarOrigin" :similar-gallery="similarGallery"
                     :tag-translations="tagTranslations" :tag-details="tagDetails" :favorites="favorites"
                     :recent-reading="visibleRecentReading" :clock="clock" :plain-text="plainText"
                     @back="goBackToGallery" @select-site="selectResultsSite" @navigate="navigate"
                     @append="appendNextPage" @retry="runSearch(requestUrl, pageIndex, {force: true, direction: pageDirection})" @retry-fusion="runSearch(requestUrl, 0)"
                     @open-settings="openSettings()" @toggle-favorite="toggleFavorite" @leave-result="leaveSearchResult" />
    </main>
    <PageMessage ref="searchMessages" />
    <div class="handoff-notification" role="status"><p v-if="handoffMessage"><UiIcon name="check" :size="17" />{{ handoffMessage }}</p></div>
    <OnboardingTour v-if="onboardingOpenFromSettings" @close="finishOnboarding" @configure="configureFromTour" />
  </div>

  <SettingsDialog ref="settingsDialog" @tag-data="onTagData" @search-reset="onSearchReset" />
</template>

<style scoped>
@media (max-width:760px) {
  .search-shell .search-hero { padding-bottom:1px; }
}
</style>
