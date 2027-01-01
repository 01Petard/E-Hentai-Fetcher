<!--
  [INPUT]: 使用全站页眉。使用详情地址指定的源站、画廊解析、阅读进度和本机书库。
  [OUTPUT]: 提供画廊详情、阅读主操作、图库与种子下载、原站入口、目录显示设置、目录定位、阅读返回、评论跳转、单图、续读、订阅返回和相似画廊搜索入口。
  [POS]: 按详情地址编排目录、阅读和下载。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, shallowRef, watch} from 'vue';
import {galleryLink, imageLink, localGalleryUrl, localImageUrl, parseGalleryDetail, parseImageDetail} from '../lib/parseDetails.js';
import {readTagCache, refreshTagTranslations} from '../lib/tagTranslations.js';
import {createGalleryDetailsLoader, galleryCacheScopeKey, galleryImageRange, gallerySourcePageUrl} from '../lib/galleryDetails.js';
import TorrentDropdown from './TorrentDropdown.vue';
import UiIcon from './UiIcon.vue';
import SiteHeader from './SiteHeader.vue';
import {openPageSettings} from '../settingsOverlay.js';
import {subscriptionContext, updateSubscriptionInbox} from '../lib/subscriptionInbox.js';
import LoadingIndicator from './LoadingIndicator.vue';
import {readLoadingStyle} from '../lib/loadingStyle.js';
import {displayImageUrl, readExEnabled, sourceOrigin, sourcePageUrl, sourceUrl} from '../lib/sourceSite.js';
import CatalogImagePreview from './CatalogImagePreview.vue';
import {favoritesKey, libraryGalleryUrl, readGalleryLibrary, toggleGalleryFavorite} from '../lib/galleryLibrary.js';
import {readImmersiveProgress} from '../lib/immersiveProgress.js';
import {defaultPreferences, defaultSearchDisplay, preferencesKey} from '../lib/configuration.js';

import {buildSearchUrl} from '../lib/search.js';

// 阅读窗和下载弹窗按需加载，详情页空闲时预取，避免首次点击长时间无反馈。
const loadImmersiveReader = () => import('./ImmersiveReader.vue');
const loadGalleryDownloadDialog = () => import('./GalleryDownloadDialog.vue');
const ImmersiveReader = defineAsyncComponent(loadImmersiveReader);
const GalleryDownloadDialog = shallowRef(null);

const kind = window.location.pathname === '/image' ? 'image' : 'gallery';
const data = ref(null);
const titleLanguage = computed(() => {
  const title = data.value?.title || '';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title) || title === data.value?.japaneseTitle) return 'ja';
  return undefined;
});
const ratingValue = computed(() => {
  const value = data.value?.rating;
  if (!value) return null;
  const rating = Number(value);
  return Number.isFinite(rating) && rating >= 0 && rating <= 5 ? rating : null;
});
const ratingLabel = computed(() => ratingValue.value === null ? '暂无评分' : `评分 ${ratingValue.value} / 5`);
const loading = ref(true);
const loadingStyle = ref(readLoadingStyle());
const error = ref('');
const catalogError = ref('');
const source = ref('');
const detailOrigin = computed(() => source.value ? new URL(source.value).origin : sourceOrigin(readExEnabled()));
const translations = ref({});
const pageSize = ref(20);
const defaultCatalogSizes = [20, 40, 60, 80, 100];
// 骨架按钮宽度取自真实文案渲染宽度，数据到达时操作区不换行、不位移。
const detailActionSkeletonWidths = [101, 101, 126, 101, 115];
const catalogPageSkeletonWidths = [67, 55, 25, 25, 55];
const usingSourceCatalogSize = ref(false);
const catalogSizes = computed(() => [...new Set([...defaultCatalogSizes, pageSize.value])].sort((a, b) => a - b));
const columns = ref(10);
const commentsCollapsed = ref(false);
const seamlessBrowse = ref(defaultPreferences.gallerySeamlessBrowse);
const catalogEnd = ref(0);
const catalogTail = ref(null);
const catalogHeading = ref(null);
const commentsSection = ref(null);
const appendingCatalog = ref(false);
const appendCatalogError = ref('');
const catalogAutoPaused = ref(false);
let catalogObserver;
let appendVersion = 0;
const pageIndex = ref(0);
const jumpOpen = ref(false);
const jumpValue = ref('');
const jumpError = ref('');
const jumpInput = ref(null);
const immersiveOpen = ref(false);
const resumePage = ref(1);
const favorites = ref([]);
const favoriteError = ref('');
const downloadError = ref('');
const downloadOpening = ref(false);
const readerOpening = ref(false);
const readerError = ref('');
const isFavorite = computed(() => favorites.value.some(item => item.url === libraryGalleryUrl(data.value?.source)));
const originParams = new URLSearchParams(location.search);
const fromInbox = ['subscriptions', 'inbox'].includes(originParams.get('from'));
const fromSearch = originParams.get('from') === 'search';
const inboxContext = fromInbox ? `&${subscriptionContext(originParams)}` : fromSearch ? '&from=search' : '';
const tagsExpanded = ref(Boolean(history.state?.tagsExpanded));
const pinned = ref(false);
function syncFloatingRead() {
  const button = document.querySelector('.detail-title-actions .primary-button');
  pinned.value = !!button && button.getBoundingClientRect().bottom < 0;
}
function saveDetailPosition() {
  if (kind !== 'gallery' || !data.value) return;
  const card = [...document.querySelectorAll('.detail-image-card')].find(node => node.getBoundingClientRect().bottom > 0 && node.getBoundingClientRect().top < innerHeight);
  history.replaceState({...history.state, tagsExpanded:tagsExpanded.value, detailScroll:scrollY,
    tile:card?.dataset.number, tileOffset:card?.getBoundingClientRect().top, catalogEnd:catalogEnd.value}, '');
}
async function restoreDetailPosition() {
  if (kind !== 'gallery' || !history.state?.detailScroll) return;
  const saved = history.state;
  tagsExpanded.value = saved.tagsExpanded;
  while (seamlessBrowse.value && data.value && catalogEnd.value < saved.catalogEnd) {
    const before = catalogEnd.value;
    await appendCatalog();
    if (catalogEnd.value <= before) break;
  }
  await nextTick();
  const tile = document.querySelector('.detail-image-card[data-number="' + Number(saved.tile) + '"]');
  window.scrollTo({top:tile ? scrollY + tile.getBoundingClientRect().top - saved.tileOffset : saved.detailScroll, behavior:'instant'});
}
async function locateReading() {
  if (!data.value.images.some(item => item.number === resumePage.value)) {
    await navigateGallery(Math.floor((resumePage.value - 1) / pageSize.value));
    await nextTick();
  }
  document.querySelector('.resume-tile')?.scrollIntoView({block:'center', behavior:'instant'});
}
function returnToList() {
  if (fromInbox) document.querySelector('.header-actions a[href^="/subscriptions"]')?.click();
  else if (history.length > 1) history.go(-1 - (history.state?.catalogDepth || 0));
  else location.assign('/?return=1');
}
let inboxEntryOpened = false;
const galleryDownloadDialog = ref(null);
const catalogPreview = ref(null);
const catalogDownloadPending = ref({});
const catalogDownloadErrors = ref({});
let requestVersion = 0;
const spriteObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    const sprite = entry.target.firstElementChild;
    if (sprite?.offsetWidth && sprite.offsetHeight) {
      const scale = Math.min(entry.contentRect.width / sprite.offsetWidth, entry.contentRect.height / sprite.offsetHeight);
      sprite.style.transform = `scale(${scale})`;
    }
  }
});
const metadataObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    entry.target.parentElement?.style.setProperty('--metadata-height', `${entry.target.getBoundingClientRect().height}px`);
  }
});
function observeMetadata(element) {
  metadataObserver.disconnect();
  if (element) metadataObserver.observe(element);
}
const vFitSprite = {
  mounted(element) { spriteObserver.observe(element); },
  unmounted(element) { spriteObserver.unobserve(element); },
};
const metadataLabels = {Posted: '发布于', Parent: '上级画廊', Visible: '可见状态', Language: '语言', 'File Size': '文件大小', Length: '总页数', Favorited: '收藏次数'};
const categoryLabels = {
  Doujinshi: '同人志',
  Manga: '漫画',
  'Artist CG': '画师 CG',
  'Game CG': '游戏 CG',
  Western: '西方作品',
  'Non-H': '非成人',
  'Image Set': '图集',
  Cosplay: '角色扮演',
  'Asian Porn': '亚洲写真',
  Misc: '其他'
};
const namespaceLabels = {
  artist: '画师',
  cosplayer: '角色扮演',
  parody: '原作',
  character: '角色',
  group: '社团',
  language: '语言',
  male: '男性',
  female: '女性',
  mixed: '混合',
  other: '其他',
  location: '场景',
  reclass: '分类',
  temp: '临时'
};
const similarDialog = ref(null);
const similarSelection = ref([]);
const similarQuery = ref('');
const similarError = ref('');
const similarOptions = computed(() => {
  const seen = new Set();
  return (data.value?.tags ?? []).flatMap(group => {
    const namespace = group.label.toLowerCase();
    if (!Object.hasOwn(namespaceLabels, namespace) || namespace === 'temp') return [];
    return group.values.flatMap(tag => {
      if (/["\\]/.test(tag.name)) return [];
      const token = `${namespace}:"${tag.name}$"`;
      if (seen.has(token)) return [];
      seen.add(token);
      return [{token, label: translatedTag(tag), group: namespaceLabels[namespace]}];
    });
  });
});

const similarPresets = computed(() => [
  { label: '同画师', namespaces: ['artist'] },
  { label: '相同作品', namespaces: ['parody'] },
  { label: '相同角色', namespaces: ['character'] },
  { label: '相似标签', namespaces: ['female', 'male', 'mixed', 'other'] }
].filter(preset => similarOptions.value.some(option => preset.namespaces.some(namespace => option.token.startsWith(`${namespace}:`)))));

function similarTokenPattern(token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\s)(-?)${escaped}(?=\\s|$)`, 'g');
}

function syncSimilarSelection() {
  similarSelection.value = similarOptions.value.filter(option => [...similarQuery.value.matchAll(similarTokenPattern(option.token))].some(match => !match[2])).map(option => option.token);
  similarError.value = '';
}

function updateSimilarSelection(token, mode) {
  similarQuery.value = similarQuery.value.replace(similarTokenPattern(token), ' ').trim();
  if (mode) similarQuery.value = [similarQuery.value, mode === 'exclude' ? `-${token}` : token].filter(Boolean).join(' ');
  syncSimilarSelection();
}

function isSimilarExcluded(token) {
  return [...similarQuery.value.matchAll(similarTokenPattern(token))].some(match => match[2] === '-');
}

function selectSimilarPreset(preset) {
  for (const option of similarOptions.value) {
    if (preset.namespaces.some(namespace => option.token.startsWith(`${namespace}:`))) updateSimilarSelection(option.token, 'include');
  }
}

function configureSimilarSearch() {
  const author = similarOptions.value.find(option => option.token.startsWith('artist:'));
  similarSelection.value = author ? [author.token] : [];
  similarQuery.value = similarSelection.value.join(' ');
  similarError.value = '';
  similarDialog.value.showModal();
}

function searchSimilarGalleries() {
  try {
    const url = buildSearchUrl(similarQuery.value, defaultSearchDisplay.filters, detailOrigin.value === sourceOrigin(true));
    location.assign(`/?${new URLSearchParams({url, from: 'similar', originGallery: source.value})}`);
  } catch (error) { similarError.value = error.message; }
}

/** 单图页阅读位置：用「当前页 / 总页数」驱动展签下方的细进度条。 */
const readingProgress = computed(() => {
  const total = data.value?.total;
  const number = data.value?.number;
  return total > 0 && number > 0 ? `${Math.min(100, number / total * 100)}%` : '0%';
});
/** 低保真图规格：分辨率来自图片节点，体积来自图信息区，缺失时只显示可得部分。 */
const previewQuality = computed(() => [data.value?.imageResolution, data.value?.imageSize].filter(Boolean).join(' · '));
const totalPages = computed(() => data.value?.totalImages ? Math.ceil(data.value.totalImages / pageSize.value) : 1);
const paginationItems = computed(() => {
  const total = totalPages.value;
  const current = pageIndex.value + 1;
  let start = Math.max(1, current - 2);
  let end = Math.min(total, current + 2);
  if (total <= 9) {
    start = 1;
    end = total;
  } else if (current <= 4) {
    start = 1;
    end = 7;
  } else if (current >= total - 3) {
    start = total - 6;
    end = total;
  }
  const pages = [...new Set([1, ...Array.from({length: end - start + 1}, (_, index) => start + index), total])].sort((a, b) => a - b);
  const items = [];
  for (const [index, page] of pages.entries()) {
    const previous = pages[index - 1];
    if (page - previous === 2) items.push(previous + 1);
    else if (page - previous > 2) items.push(`gap-${previous}-${page}`);
    items.push(page);
  }
  return items;
});
const tagCount = computed(() => data.value?.tags.reduce((sum, group) => sum + group.values.length, 0) || 0);
const hasMoreCatalogImages = computed(() => catalogEnd.value > 0 && catalogEnd.value < data.value?.totalImages);
const canAutoAppend = computed(() => seamlessBrowse.value && hasMoreCatalogImages.value && !loading.value && !appendingCatalog.value &&
  !catalogError.value && !appendCatalogError.value && !catalogAutoPaused.value);
const catalogRange = computed(() => catalogEnd.value && data.value
  ? galleryImageRange(data.value.imageStart, catalogEnd.value, data.value.totalImages) : data.value?.imageRange);
const gallerySlots = computed(() => {
  const start = data.value?.imageStart ?? pageIndex.value * pageSize.value + 1;
  const end = catalogEnd.value || (data.value ? Math.min(data.value.totalImages, start + pageSize.value - 1) : start + pageSize.value - 1);
  const images = new Map(data.value?.images.map(image => [image.number, image]) || []);
  return Array.from({length: Math.max(0, end - start + 1)}, (_, index) => images.get(start + index) || {number: start + index});
});


function translatedTag(tag) {
  const translated = translations.value[tag.key];
  return translated ? new DOMParser().parseFromString(translated, 'text/html').body.textContent.trim() || tag.name : tag.name;
}

function metadataValue(item) {
  if (item.label === 'Visible') return {Yes: '是', No: '否'}[item.value] || item.value;
  if (item.label === 'Language') return {Japanese: '日语', English: '英语', Chinese: '中文', Korean: '韩语'}[item.value] || item.value;
  if (item.label === 'Length') return item.value.replace(/\bpages?\b/i, '页');
  if (item.label === 'Favorited') return item.value.replace(/\btimes?\b/i, '次');
  return item.value;
}

function refreshGalleryLibrary() {
  try {
    favorites.value = readGalleryLibrary(localStorage, favoritesKey);
    const persist = JSON.parse(localStorage.getItem(preferencesKey))?.immersiveSaveProgress === true;
    resumePage.value = data.value?.source ? readImmersiveProgress(data.value.source, data.value.totalImages, persist) : 1;
  } catch { /* Reading still works when browser storage is unavailable. */ }
}

function toggleFavorite() {
  favoriteError.value = '';
  try { favorites.value = toggleGalleryFavorite(localStorage, data.value); }
  catch { favoriteError.value = '无法保存收藏项，请检查浏览器存储'; }
}

function closeReader() {
  immersiveOpen.value = false;
  refreshGalleryLibrary();
}

async function fetchSource(url, signal) {
  const target = sourcePageUrl(url) || sourceUrl(url);
  const response = await fetch('/fetch', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({url: target, userAgent: navigator.userAgent, extended: true}),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '本地请求失败');
  if (result.status !== 200) throw new Error(`目标站点返回 HTTP ${result.status}`);
  return result.body;
}

const galleryLoader = createGalleryDetailsLoader({fetchPage: fetchSource, parsePage: parseGalleryDetail});
let cancelPreload;

function preloadDetailActions() {
  if (kind !== 'gallery') return;
  void loadImmersiveReader().catch(() => {});
  void loadGalleryDownloadDialog().catch(() => {});
}

async function openReader() {
  if (readerOpening.value) return;
  readerError.value = '';
  readerOpening.value = true;
  try {
    await loadImmersiveReader();
    immersiveOpen.value = true;
  } catch {
    readerError.value = '阅读组件加载失败，请重新点击开始阅读';
  } finally {
    readerOpening.value = false;
  }
}

async function openGalleryDownload() {
  if (downloadOpening.value) return;
  const gallery = data.value;
  downloadError.value = '';
  downloadOpening.value = true;
  try {
    if (!GalleryDownloadDialog.value) GalleryDownloadDialog.value = (await loadGalleryDownloadDialog()).default;
    await nextTick();
    if (data.value?.source === gallery.source) galleryDownloadDialog.value?.open(gallery);
  } catch {
    downloadError.value = '下载组件加载失败，请重新点击图库下载';
  } finally {
    downloadOpening.value = false;
  }
}

async function load() {
  catalogPreview.value?.close();
  cancelCatalogAppend();
  catalogEnd.value = 0;
  catalogAutoPaused.value = false;
  loadingStyle.value = readLoadingStyle();
  const version = ++requestVersion;
  const params = new URLSearchParams(window.location.search);
  const explicit = sourcePageUrl(params.get('url'));
  const target = (kind === 'gallery' ? galleryLink : imageLink)(explicit || params.get('url'), explicit || undefined);
  const sameGallery = kind === 'gallery' && target && data.value?.source === gallerySourcePageUrl(target, 0);
  if (!sameGallery) data.value = null;
  error.value = '';
  catalogError.value = '';
  downloadError.value = '';
  source.value = target;
  if (!target) {
    error.value = '详情地址无效，请从搜索结果进入';
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    if (kind === 'image') {
      const parsed = parseImageDetail(await fetchSource(target), target);
      if (version === requestVersion) {
        data.value = parsed;
        document.title = `${parsed.title} · Gallery Lens`;
      }
    } else {
      if (sameGallery) data.value = {...data.value, images: []};
      usingSourceCatalogSize.value = params.get('catalog') === 'source' || (!params.has('page') && new URL(target).searchParams.has('p'));
      await galleryLoader.load({
        target, pageSize: pageSize.value, matchSourcePage: usingSourceCatalogSize.value,
        requestedPage: params.has('page') ? Number(params.get('page')) : null,
        onOverview(overview, index, catalogSize) {
          if (version !== requestVersion) return;
          pageSize.value = catalogSize;
          pageIndex.value = index;
          catalogEnd.value = Math.min(overview.totalImages, overview.imageStart + catalogSize - 1);
          data.value = overview;
          if (fromInbox && !inboxEntryOpened) {
            inboxEntryOpened = true;
            const id = new URL(overview.source).pathname.replace(/\/?$/, '/');
            void updateSubscriptionInbox(current => current.entries.some(item => item.id === id && !item.read)
              ? {...current, entries: current.entries.map(item => item.id === id ? {...item, read: true} : item)}
              : null).catch(() => {});
          }
          refreshGalleryLibrary();
          if (params.get('read') === '1' && overview.totalImages > 0) {
            immersiveOpen.value = true;
            const url = new URL(location.href);
            url.searchParams.delete('read');
            history.replaceState(history.state, '', url);
          }
          document.title = `${overview.title} · Gallery Lens`;
        },
        onImages(images) {
          if (version === requestVersion) data.value = {...data.value, images};
        },
      });
    }
  } catch (failure) {
    if (version === requestVersion) {
      if (kind === 'gallery' && data.value) catalogError.value = failure.message || '图片目录加载失败';
      else error.value = failure.message || '详情加载失败';
    }
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

async function appendCatalog() {
  if (!seamlessBrowse.value || !hasMoreCatalogImages.value || loading.value || appendingCatalog.value || catalogError.value) return;
  const version = ++appendVersion;
  const gallery = data.value;
  const start = catalogEnd.value + 1;
  const end = Math.min(gallery.totalImages, start + pageSize.value - 1);
  catalogAutoPaused.value = false;
  appendingCatalog.value = true;
  appendCatalogError.value = '';
  try {
    const images = await galleryLoader.loadImages({gallery, start, end});
    if (version !== appendVersion || !images) return;
    data.value = {...data.value, images: [...data.value.images, ...images]};
    catalogEnd.value = end;
  } catch (failure) {
    if (version === appendVersion) appendCatalogError.value = failure.message || '后续图片加载失败';
  } finally {
    if (version === appendVersion) appendingCatalog.value = false;
  }
}

function cancelCatalogAppend() {
  ++appendVersion;
  appendingCatalog.value = false;
  appendCatalogError.value = '';
}

function syncSeamlessBrowse() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    seamlessBrowse.value = typeof saved?.gallerySeamlessBrowse === 'boolean' ? saved.gallerySeamlessBrowse : defaultPreferences.gallerySeamlessBrowse;
  } catch { /* Keep the current catalog mode when storage is unavailable. */ }
}

function saveSeamlessBrowse() {
  try {
    const stored = JSON.parse(localStorage.getItem(preferencesKey)) || {};
    localStorage.setItem(preferencesKey, JSON.stringify({...stored, gallerySeamlessBrowse: seamlessBrowse.value}));
  } catch { /* The current tab still uses the selected catalog mode. */ }
}

function jumpToComments() {
  catalogAutoPaused.value = true;
  cancelCatalogAppend();
  commentsCollapsed.value = false;
  commentsSection.value?.querySelector('summary')?.focus({preventScroll: true});
  commentsSection.value?.scrollIntoView({block: 'start', behavior: 'instant'});
}

watch(seamlessBrowse, enabled => {
  if (enabled || !data.value || kind !== 'gallery') return;
  cancelCatalogAppend();
  catalogAutoPaused.value = false;
  const pageEnd = Math.min(data.value.totalImages, data.value.imageStart + pageSize.value - 1);
  if (catalogEnd.value <= pageEnd) return;
  catalogPreview.value?.close();
  data.value = {...data.value, images: data.value.images.filter(image => image.number <= pageEnd)};
  catalogEnd.value = pageEnd;
}, {flush: 'sync'});

watch([canAutoAppend, catalogTail], ([active, tail], [, previousTail]) => {
  if (!catalogObserver) return;
  if (previousTail) catalogObserver.unobserve(previousTail);
  if (active && tail) catalogObserver.observe(tail);
}, {flush: 'post'});

function navigate(url) {
  if (!url) return;
  window.history.pushState(null, '', localImageUrl(url) + inboxContext);
  window.scrollTo(0, 0);
  load();
}

async function navigateGallery(index) {
  if (!data.value || index < 0 || index >= totalPages.value) return;
  jumpOpen.value = false;
  jumpError.value = '';
  saveDetailPosition();
  window.history.pushState({catalogDepth:(history.state?.catalogDepth || 0)+1}, '', galleryPageHref(index));
  pageIndex.value = index;
  window.scrollTo(0, 0);
  await load();
}

async function openPageJump() {
  jumpValue.value = String(pageIndex.value + 1);
  jumpError.value = '';
  jumpOpen.value = true;
  await nextTick();
  jumpInput.value?.select();
}

function submitPageJump() {
  const raw = String(jumpValue.value).trim();
  const number = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(number) || number < 1 || number > totalPages.value) {
    jumpError.value = `请输入 1 到 ${totalPages.value} 之间的页码`;
    return;
  }
  navigateGallery(number - 1);
}

function galleryPageHref(index) {
  const url = new URL(localGalleryUrl(data.value.source) + inboxContext, window.location.origin);
  if (index) url.searchParams.set('page', String(index));
  if (usingSourceCatalogSize.value) url.searchParams.set('catalog', 'source');
  return url.pathname + url.search;
}

function imageDownloadHref(url, variant, number = data.value.number) {
  return `/api/image-download?${new URLSearchParams({url, page: String(number), variant, site: new URL(detailOrigin.value).hostname})}`;
}

async function downloadCatalogImage(item, variant) {
  if (catalogDownloadPending.value[item.number]) return;
  catalogDownloadPending.value[item.number] = true;
  catalogDownloadErrors.value[item.number] = '';
  try {
    const detail = parseImageDetail(await fetchSource(item.url), item.url);
    const url = variant === 'original' ? detail.original : detail.image;
    if (!url) throw new Error(variant === 'original' ? '此页未提供原图下载地址' : '此页未提供低保真图下载地址');
    const link = document.createElement('a');
    link.href = imageDownloadHref(url, variant, item.number);
    document.body.append(link);
    link.click();
    link.remove();
  } catch (failure) {
    catalogDownloadErrors.value[item.number] = failure.message || '图片下载失败';
  } finally {
    catalogDownloadPending.value[item.number] = false;
  }
}

function changePageSize() {
  if (!defaultCatalogSizes.includes(pageSize.value)) return;
  usingSourceCatalogSize.value = false;
  try {
    localStorage.setItem('gallery-lens.gallery-page-size', String(pageSize.value));
  } catch { /* Keep this setting for the current tab. */
  }
  const firstImage = data.value?.imageStart || data.value?.images[0]?.number || 1;
  navigateGallery(Math.floor((firstImage - 1) / pageSize.value));
}

function changeColumns() {
  if (!Number.isInteger(columns.value) || columns.value < 2 || columns.value > 10) return;
  try {
    localStorage.setItem('gallery-lens.gallery-columns', String(columns.value));
  } catch { /* Keep this setting for the current tab. */
  }
}

function updateCommentsCollapsed(event) {
  // 数据到达前评论区固定展开，折叠偏好只作用于真实评论内容。
  if (!data.value) return;
  commentsCollapsed.value = !event.currentTarget.open;
  try {
    localStorage.setItem('gallery-lens.comments-collapsed', commentsCollapsed.value ? '1' : '0');
  } catch { /* Keep the current state for this page. */
  }
}

function onPopState() {
  immersiveOpen.value = false;
  void load().then(restoreDetailPosition);
}

function onKeydown(event) {
  if (document.querySelector('dialog[open]')) return;
  if (kind !== 'image' || !data.value || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (event.key === 'ArrowLeft' && data.value.prev) navigate(data.value.prev);
  if (event.key === 'ArrowRight' && data.value.next) navigate(data.value.next);
}

function onCacheScopeChange(event) {
  if ([favoritesKey, preferencesKey, null].includes(event.key)) refreshGalleryLibrary();
  if (event.key === preferencesKey || event.key === null) syncSeamlessBrowse();
  if (event.key !== galleryCacheScopeKey && event.key !== null) return;
  settingsCacheScope = localStorage.getItem(galleryCacheScopeKey);
  data.value = null;
  load();
}

let settingsCacheScope;
function syncPageSettings() {
  const scope = localStorage.getItem(galleryCacheScopeKey);
  if (scope !== settingsCacheScope) {
    data.value = null;
    load();
    settingsCacheScope = scope;
  }
  loadingStyle.value = readLoadingStyle();
  syncSeamlessBrowse();
  refreshGalleryLibrary();
}

onMounted(async () => {
  settingsCacheScope = localStorage.getItem(galleryCacheScopeKey);
  syncPageSettings();
  if (kind === 'gallery') {
    if ('requestIdleCallback' in window) {
      const idle = requestIdleCallback(preloadDetailActions, {timeout: 1500});
      cancelPreload = () => cancelIdleCallback(idle);
    } else {
      const timer = setTimeout(preloadDetailActions, 400);
      cancelPreload = () => clearTimeout(timer);
    }
  }
  if (kind === 'gallery' && 'IntersectionObserver' in window) {
    catalogObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target === catalogHeading.value) catalogAutoPaused.value = false;
        if (entry.target === catalogTail.value && canAutoAppend.value) void appendCatalog();
      }
    }, {rootMargin: '0px 0px 480px 0px'});
    if (catalogHeading.value) catalogObserver.observe(catalogHeading.value);
  }
  window.addEventListener('popstate', onPopState);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('storage', onCacheScopeChange);
  window.addEventListener('pageshow', refreshGalleryLibrary);
  window.addEventListener('gallery-lens:settings-changed', syncPageSettings);
  try {
    const cached = Number(localStorage.getItem('gallery-lens.gallery-page-size'));
    if (defaultCatalogSizes.includes(cached)) pageSize.value = cached;
    localStorage.setItem('gallery-lens.gallery-page-size', String(pageSize.value));
    const cachedColumns = Number(localStorage.getItem('gallery-lens.gallery-columns'));
    if (Number.isInteger(cachedColumns) && cachedColumns >= 2 && cachedColumns <= 10) columns.value = cachedColumns;
    localStorage.setItem('gallery-lens.gallery-columns', String(columns.value));
    commentsCollapsed.value = localStorage.getItem('gallery-lens.comments-collapsed') === '1';
  } catch { /* Keep the default page size. */
  }
  if (kind === 'gallery') {
    window.addEventListener('scroll', syncFloatingRead, {passive:true});
    window.addEventListener('pagehide', saveDetailPosition);
  }
  void load().then(restoreDetailPosition);
  const cached = await readTagCache();
  if (cached?.translations) translations.value = cached.translations;
  else {
    try {
      translations.value = (await refreshTagTranslations()).translations;
    } catch { /* Show source names while translations are unavailable. */
    }
  }
});
onUnmounted(() => {
  requestVersion++;
  ++appendVersion;
  cancelPreload?.();
  cancelPreload = null;
  catalogObserver?.disconnect();
  window.removeEventListener('scroll', syncFloatingRead);
  window.removeEventListener('pagehide', saveDetailPosition);
  spriteObserver.disconnect();
  metadataObserver.disconnect();
  window.removeEventListener('popstate', onPopState);
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('storage', onCacheScopeChange);
  window.removeEventListener('pageshow', refreshGalleryLibrary);
  window.removeEventListener('gallery-lens:settings-changed', syncPageSettings);
});
</script>

<template>
  <div class="detail-shell" :class="kind === 'gallery' ? 'gallery-page' : 'image-page'">
    <SiteHeader :inbox-back="fromInbox" @settings="openPageSettings()" />
    <dialog ref="similarDialog" class="settings-dialog similar-dialog" aria-labelledby="similar-title">
      <div class="dialog-heading"><h2 id="similar-title">找相似画廊</h2><button type="button" class="close-button" aria-label="关闭相似画廊搜索" @click="similarDialog.close()"><UiIcon name="x" :size="20" /></button></div>
      <form class="similar-form" @submit.prevent="searchSimilarGalleries">
        <p>默认使用画师标签。勾选标签可缩小范围，排除标签可去掉不想看的结果。</p>
        <div class="similar-presets"><button v-for="preset in similarPresets" :key="preset.label" type="button" class="settings-action-button" @click="selectSimilarPreset(preset)">{{ preset.label }}</button></div>
        <p>选择更多条件通常会减少搜索结果。搜索基于源站标签。</p>
        <fieldset class="similar-options">
          <legend>选择画师或标签</legend>
          <div v-for="option in similarOptions" :key="option.token" class="similar-option"><label><input type="checkbox" :checked="similarSelection.includes(option.token)" @change="updateSimilarSelection(option.token, $event.target.checked ? 'include' : '')" /> {{ option.group }} · {{ option.label }}</label><button type="button" :aria-pressed="isSimilarExcluded(option.token)" :aria-label="`排除 ${option.group} · ${option.label}`" @click="updateSimilarSelection(option.token, isSimilarExcluded(option.token) ? '' : 'exclude')">{{ isSimilarExcluded(option.token) ? '已排除' : '排除' }}</button></div>
        </fieldset>
        <label for="similar-query">搜索条件</label>
        <textarea id="similar-query" v-model="similarQuery" rows="3" :aria-invalid="Boolean(similarError)" :aria-describedby="similarError ? 'similar-error' : undefined" @input="syncSimilarSelection"></textarea>
        <p v-if="similarError" id="similar-error" class="form-error" role="alert">{{ similarError }}</p>
        <button type="submit" class="primary-button">搜索相似画廊 <UiIcon name="arrow-right" :size="15" /></button>
      </form>
    </dialog>
    <main class="detail-main">
      <div v-if="kind === 'image' && loading" class="detail-state" role="status"><LoadingIndicator :variant="loadingStyle"/>
        <h1>正在整理{{ kind === 'gallery' ? '画廊' : '图片' }}内容…</h1></div>
      <div v-else-if="error" class="detail-state" role="alert"><h1>无法显示详情</h1>
        <p>{{ error }}</p><div class="message-actions"><a href="/">主页</a><a href="/debug">前往调试页</a></div></div>
      <template v-else-if="kind === 'gallery'">
        <button v-if="pinned && data?.totalImages && !immersiveOpen" class="floating-read primary-button" type="button" @click="openReader">{{ resumePage > 1 ? '继续阅读 · 第 ' + resumePage + ' 页' : '开始阅读' }}</button>
        <section class="detail-overview" :class="{ 'is-loaded': data }" :aria-busy="!data">
          <span v-if="!data" class="sr-only" role="status">正在加载画廊信息…</span>
          <div class="detail-overview-heading">
            <div class="detail-title-row">
              <template v-if="data">
                <span class="category detail-title-action" :data-category="data.category">{{ categoryLabels[data.category] || data.category || '未分类' }}</span>
                <span class="detail-rating" role="img" :aria-label="ratingLabel" :title="ratingLabel">
                  <span v-if="ratingValue !== null && data.ratingPosition" class="rating-stars" :style="{backgroundImage: `url(https://ehgt.org/g/${data.ratingSprite || 'rt.png'})`, backgroundPosition: data.ratingPosition}"></span>
                  <span v-else class="detail-rating-fallback" :style="{'--rating-fill': `${(ratingValue ?? 0) * 20}%`}" aria-hidden="true">★★★★★</span>
                </span>
              </template>
              <template v-else>
                <span class="detail-skeleton-category detail-placeholder" aria-hidden="true"></span>
                <span class="detail-skeleton-rating detail-placeholder" aria-hidden="true"></span>
              </template>
              <div class="detail-title-actions" role="group" aria-label="画廊操作">
                <template v-if="data">
                  <button type="button" class="detail-title-action" :aria-pressed="isFavorite" @click="toggleFavorite"><UiIcon name="bookmark" :size="16"/>{{ isFavorite ? '已收藏画廊' : '收藏画廊' }}</button>
                  <button type="button" class="detail-title-action" :disabled="downloadOpening" :aria-busy="downloadOpening" @pointerenter="preloadDetailActions" @focus="preloadDetailActions" @click="openGalleryDownload()"><UiIcon name="archive" :size="16"/>{{ downloadOpening ? '正在打开…' : '图库下载' }}</button>
                  <TorrentDropdown :key="data.torrentUrl" :item="data" action-first class="detail-title-action"/>
                  <a v-if="source" class="detail-title-action" :href="source" target="_blank" rel="noopener noreferrer"><UiIcon name="external" :size="16"/>原站页面</a>
                  <button type="button" class="primary-button detail-title-action" :aria-busy="readerOpening" @pointerenter="preloadDetailActions" @focus="preloadDetailActions" @click="openReader()">
                    <UiIcon name="book" :size="16"/>{{ resumePage > 1 ? `继续阅读 · 第 ${resumePage} 页` : '开始阅读' }}
                  </button>
                </template>
                <template v-else>
                  <span v-for="(width, index) in detailActionSkeletonWidths" :key="index" class="detail-skeleton-action detail-placeholder" :class="{ 'is-primary': index === detailActionSkeletonWidths.length - 1 }" :style="{ width: `${width}px` }" aria-hidden="true"></span>
                </template>
              </div>
            </div>
            <h1 v-if="data" :lang="titleLanguage">{{ data.title }}</h1>
            <h1 v-else class="detail-skeleton-title" aria-hidden="true"><span class="detail-placeholder"></span></h1>
            <p v-if="data?.japaneseTitle" class="detail-subtitle">{{ data.japaneseTitle }}</p>
            <p v-else-if="!data" class="detail-subtitle detail-skeleton-subtitle" aria-hidden="true"><span class="detail-placeholder"></span></p>
            <template v-if="data">
              <p v-if="favoriteError" class="form-error" role="alert">{{ favoriteError }}</p>
              <p v-if="downloadError" class="form-error" role="alert">{{ downloadError }}</p>
              <p v-if="readerError" class="form-error" role="alert">{{ readerError }}</p>
            </template>
          </div>
          <div class="detail-overview-body">
            <template v-if="data">
            <div v-if="data.cover" class="detail-cover"><img :src="displayImageUrl(data.cover)" :alt="data.title"/></div>
            <div v-if="data.uploader || data.metadata.length" :ref="observeMetadata" class="detail-metadata-panel"><div class="detail-panel-heading"><h2><UiIcon name="info" :size="20"/>基本信息</h2></div><dl class="detail-metadata">
              <div v-if="data.uploader">
                <dt>上传者</dt>
                <dd><a v-if="data.uploaderUrl" :href="`/?url=${encodeURIComponent(data.uploaderUrl)}`">{{ data.uploader }}</a><span v-else>{{ data.uploader }}</span></dd>
              </div>
              <div v-for="item in data.metadata" :key="item.label">
                <dt>{{ metadataLabels[item.label] || item.label }}</dt>
                <dd :class="{'detail-favorites': item.label === 'Favorited'}"><a v-if="item.url" :href="localGalleryUrl(item.url)">{{ metadataValue(item) }}</a><span v-else>{{ metadataValue(item) }}</span></dd>
              </div>
            </dl></div>
            <div v-if="data.tags.length" class="detail-tags-panel">
              <div class="detail-panel-heading">
                <h2><UiIcon name="tag" :size="20"/>标签 <small>{{ tagCount }} 项</small></h2>
                <button v-if="similarOptions.length" type="button" class="similar-search-entry" @click="configureSimilarSearch">
                  <UiIcon name="search" :size="15" />
                  找相似画廊
                </button>
              </div>
              <button v-if="tagCount > 12 || data.tags.length > 5" class="expand-tags" type="button" :aria-expanded="tagsExpanded" @click="tagsExpanded = !tagsExpanded">{{ tagsExpanded ? '收起标签' : '展开全部标签' }}</button>
              <div class="detail-tag-groups" :class="{'all-tags':tagsExpanded}" tabindex="0" aria-label="画廊标签，可滚动查看更多">
                <div v-for="group in data.tags" :key="group.label" class="detail-tag-row"><strong>{{ namespaceLabels[group.label] || group.label }}</strong>
                  <div><span v-for="tag in group.values" :key="tag.key || tag.name" :title="tag.name">{{ translatedTag(tag) }}</span></div>
                </div>
              </div>
            </div>
            </template>
            <template v-else>
              <div class="detail-cover detail-cover-skeleton detail-placeholder" aria-hidden="true"></div>
              <div class="detail-metadata-panel"><div class="detail-panel-heading"><h2><UiIcon name="info" :size="20"/>基本信息</h2></div>
                <div class="detail-metadata-skeleton" aria-hidden="true"><div v-for="row in 8" :key="row"><span class="detail-placeholder"></span><span class="detail-placeholder"></span></div></div>
              </div>
              <div class="detail-tags-panel">
                <div class="detail-panel-heading">
                  <h2><UiIcon name="tag" :size="20"/>标签 <small class="detail-skeleton-count detail-placeholder" aria-hidden="true"></small></h2>
                  <span class="similar-search-entry detail-skeleton-button detail-placeholder" aria-hidden="true"></span>
                </div>
                <div class="detail-tags-skeleton" aria-hidden="true"><div v-for="row in 5" :key="row" class="detail-skeleton-tag-row"><span class="detail-placeholder detail-skeleton-tag-label"></span><div class="detail-skeleton-tag-values"><span v-for="tag in (row % 2 ? 4 : 3)" :key="tag" class="detail-placeholder"></span></div></div></div>
              </div>
            </template>
          </div>
        </section>
        <section class="detail-section detail-catalog" :class="{ 'is-loaded': data }" :aria-busy="loading">
          <div ref="catalogHeading" class="detail-section-heading">
            <div class="detail-catalog-title">
              <h2><UiIcon name="image" :size="23"/>图片目录 <small v-if="data">{{ catalogRange }}</small><small v-else class="detail-skeleton-range detail-placeholder" aria-hidden="true"></small></h2>
              <template v-if="data">
                <button v-if="resumePage > 1" type="button" class="settings-action-button" @click="locateReading">定位第 {{ resumePage }} 页</button>
                <button type="button" class="settings-action-button" popovertarget="catalog-settings"><UiIcon name="settings" :size="15"/>显示设置</button>
                <div id="catalog-settings" popover class="detail-menu detail-gallery-settings"><label for="gallery-page-size">每页数量 <select id="gallery-page-size" v-model.number="pageSize" @change="changePageSize">
                  <option v-for="size in catalogSizes" :key="size" :value="size">{{ size }}</option>
                </select><UiIcon class="gallery-select-arrow" name="chevron-down" :size="14" /></label><label for="gallery-columns">每行数量 <select id="gallery-columns" v-model.number="columns" @change="changeColumns">
                  <option v-for="count in [5, 6, 7, 8, 9, 10]" :key="count" :value="count">{{ count }}</option>
                </select><UiIcon class="gallery-select-arrow" name="chevron-down" :size="14" /></label><label class="detail-seamless-toggle"><input v-model="seamlessBrowse" type="checkbox" @change="saveSeamlessBrowse" /> 无缝浏览</label></div>
              </template>
              <span v-else class="detail-skeleton-settings detail-placeholder" aria-hidden="true"></span>
            </div>
            <div class="detail-gallery-controls">
              <template v-if="data">
                <nav class="detail-pages" aria-label="图片目录分页与评论">
                  <button type="button" @click="jumpToComments">查看评论</button>
                  <button type="button" :disabled="pageIndex === 0" @click="navigateGallery(pageIndex - 1)">上一页</button>
                  <template v-for="item in paginationItems" :key="item">
                    <button v-if="typeof item === 'number'" type="button" :aria-current="item === pageIndex + 1 ? 'page' : undefined" :aria-label="`第 ${item} 页`" @click="navigateGallery(item - 1)">{{ item }}</button>
                    <button v-else type="button" aria-label="跳转到指定页" :aria-expanded="jumpOpen" aria-controls="gallery-page-jump" @click="openPageJump">…</button>
                  </template>
                  <button type="button" :disabled="pageIndex >= totalPages - 1" @click="navigateGallery(pageIndex + 1)">下一页</button>
                </nav>
                <div v-if="jumpOpen" id="gallery-page-jump" class="detail-page-jump">
                  <form @submit.prevent="submitPageJump">
                    <label class="sr-only" for="gallery-jump-page">跳转到第几页</label>
                    <input id="gallery-jump-page" ref="jumpInput" v-model="jumpValue" type="number" min="1" :max="totalPages" inputmode="numeric" @keydown.esc="jumpOpen = false"/>
                    <button type="submit">跳转</button>
                    <button type="button" @click="jumpOpen = false">取消</button>
                    <span v-if="jumpError" class="detail-page-error" role="alert">{{ jumpError }}</span>
                  </form>
                </div>
              </template>
              <div v-else class="detail-pages detail-pages-skeleton" aria-hidden="true"><span v-for="(width, index) in catalogPageSkeletonWidths" :key="index" class="detail-skeleton-page detail-placeholder" :style="{ width: `${width}px` }"></span></div>
            </div>
          </div>
          <p v-if="catalogError" class="detail-catalog-error" role="alert">{{ catalogError }} <button type="button" @click="load">重试</button></p>
          <p v-else-if="loading" class="sr-only" role="status">正在加载图片目录…</p>
          <div v-if="gallerySlots.length" class="detail-image-grid" :style="{ '--gallery-columns': columns }">
            <div v-for="item in gallerySlots" :key="item.number" class="detail-image-card" :data-number="item.number" :class="{'resume-tile': resumePage > 1 && resumePage === item.number, 'detail-image-placeholder': !item.url}">
              <template v-if="item.url">
              <a class="detail-image-link" :href="localImageUrl(item.url) + inboxContext" @pointerenter="catalogPreview.open(item, $event)" @pointerleave="catalogPreview.close()" @focus="catalogPreview.open(item, $event)" @blur="catalogPreview.close()" @click="catalogPreview.close()">
                <div v-fit-sprite class="detail-sprite-frame">
                  <div class="detail-sprite" :style="{ width: item.width, height: item.height, backgroundImage: `url('${item.sprite}')`, backgroundPosition: item.position }"></div>
                </div>
                <span v-if="resumePage > 1 && resumePage === item.number" class="resume-label">上次读到这里</span>
                <span class="detail-image-number">{{ item.number }}</span><span class="detail-image-name" :title="item.name">{{ item.name }}</span>
              </a>
              <div class="detail-image-downloads" role="group" :aria-label="`第 ${item.number} 张图片下载`">
                <button type="button" :disabled="catalogDownloadPending[item.number]" :aria-label="`下载第 ${item.number} 张原图`" @click="downloadCatalogImage(item, 'original')">
                  <UiIcon name="download" :size="13"/>
                  原图
                </button>
                <button type="button" :disabled="catalogDownloadPending[item.number]" :aria-label="`下载第 ${item.number} 张低保真图`" @click="downloadCatalogImage(item, 'preview')">
                  <UiIcon name="download" :size="13"/>
                  高清
                </button>
              </div>
              <span v-if="catalogDownloadErrors[item.number]" class="detail-image-download-error" role="alert">{{ catalogDownloadErrors[item.number] }}</span>
              </template>
              <template v-else>
                <div class="detail-image-link detail-image-link-skeleton" aria-hidden="true">
                  <div class="detail-sprite-frame detail-placeholder"></div>
                  <span class="detail-image-number">{{ item.number }}</span>
                  <span class="detail-image-name detail-skeleton-name"><span class="detail-placeholder"></span></span>
                </div>
              </template>
            </div>
          </div>
          <p v-else>本页没有可显示的图片缩略图</p>
          <div v-if="!data && seamlessBrowse" class="detail-catalog-tail detail-catalog-tail-skeleton" aria-hidden="true"><span class="detail-skeleton-tail detail-placeholder"></span></div>
          <div v-if="seamlessBrowse && hasMoreCatalogImages && !loading && !catalogError" ref="catalogTail" class="detail-catalog-tail">
            <p v-if="appendCatalogError" class="detail-catalog-error" role="alert">{{ appendCatalogError }} <button type="button" @click="appendCatalog">重试加载更多图片</button></p>
            <p v-else-if="appendingCatalog" role="status">正在加载后续图片…</p>
            <button v-else type="button" class="settings-action-button" @click="appendCatalog">加载更多图片</button>
          </div>
          <CatalogImagePreview ref="catalogPreview" :fetch-source="fetchSource" :loading-style="loadingStyle"/>
        </section>
        <details ref="commentsSection" class="detail-section detail-comments" :aria-busy="!data" :open="!data || !commentsCollapsed" @toggle="updateCommentsCollapsed">
          <summary><span class="detail-comments-title">评论 <small v-if="data">{{ data.comments.length }} 条</small><small v-else class="detail-skeleton-count detail-placeholder" aria-hidden="true"></small></span><span class="detail-comments-toggle">{{ data ? (commentsCollapsed ? '展开' : '收起') : '' }}</span>
          </summary>
          <template v-if="data">
            <div v-if="data.comments.length" class="detail-comment-list">
              <article v-for="(comment, index) in data.comments" :key="index" class="detail-comment">
                <div class="detail-comment-header"><strong>{{ comment.author }}</strong><span>{{ comment.posted }}</span><span v-if="comment.score">评分 {{ comment.score }}</span></div>
                <p>{{ comment.body }}</p></article>
            </div>
            <div v-else class="detail-comment-empty">
              <span class="detail-comment-empty-icon"><UiIcon name="comment" :size="24" /></span>
              <strong>暂无评论</strong>
              <p>这个图库还没有收到评论</p>
            </div>
          </template>
          <div v-else class="detail-comments-skeleton" aria-hidden="true">
            <div v-for="row in 2" :key="row"><span class="detail-placeholder detail-skeleton-comment-meta"></span><span class="detail-placeholder detail-skeleton-line"></span></div>
          </div>
        </details>
      </template>
      <template v-else-if="data">
        <article class="image-view">
          <header class="image-view-head">
            <div class="image-view-meta">
              <nav class="detail-breadcrumb" aria-label="当前位置"><a href="/">搜索结果</a><span>/</span><a v-if="data.gallery" :href="localGalleryUrl(data.gallery) + inboxContext">画廊详情</a><span>/</span><span>第 {{
                  data.number
                }} 页</span></nav>
              <a v-if="source" class="detail-source-link" :href="source" target="_blank" rel="noopener noreferrer"><UiIcon name="external" :size="14"/>原站页面</a>
            </div>
            <div class="image-view-lead">
              <div class="image-view-title">
                <h1 :lang="titleLanguage">{{ data.title }}</h1>
                <p v-if="data.info">{{ data.info }}</p>
              </div>
              <p class="image-view-counter" :aria-label="`第 ${data.number} 页，共 ${data.total || '未知'} 页`">
                <span class="image-view-count"><strong>{{ data.number }}</strong><span>/ {{ data.total || '?' }}</span></span>
                <span class="image-view-progress" aria-hidden="true"><i :style="{ width: readingProgress }"></i></span>
              </p>
            </div>
            <div class="image-view-toolbar">
              <nav class="image-nav" aria-label="图片导航">
                <button type="button" :disabled="!data.prev" @click="navigate(data.prev)"><UiIcon name="previous" :size="14"/>上一页</button>
                <a v-if="data.gallery" :href="localGalleryUrl(data.gallery) + inboxContext"><UiIcon name="image" :size="14"/>图片目录</a>
                <button type="button" :disabled="!data.next" @click="navigate(data.next)">下一页<UiIcon name="next" :size="14"/></button>
              </nav>
              <p class="image-view-hint"><kbd>←</kbd><kbd>→</kbd> 切换页面</p>
              <div class="image-downloads" aria-label="下载图片">
                <a class="image-download image-download-quiet" :href="imageDownloadHref(data.image, 'preview')"><UiIcon name="download" :size="14"/>低保真图<small v-if="previewQuality">{{ previewQuality }}</small></a>
                <a v-if="data.original" class="image-download image-download-main" :href="imageDownloadHref(data.original, 'original')"><UiIcon name="download" :size="14"/>下载原图<small v-if="data.originalResolution || data.originalSize">{{ [data.originalResolution, data.originalSize].filter(Boolean).join(' · ') }}</small></a>
                <span v-else class="image-download-missing">此页未提供原图下载地址</span>
              </div>
            </div>
          </header>
          <div class="image-stage">
            <div class="image-stage-frame"><img :src="data.image" :alt="`${data.title} 第 ${data.number} 页`" referrerpolicy="no-referrer"/></div>
          </div>
        </article>
      </template>
    </main>
    <div v-if="readerOpening" class="immersive-backdrop immersive-opening" role="status" aria-live="polite">
      <LoadingIndicator :variant="loadingStyle" dark/><span>正在打开阅读窗…</span>
    </div>
    <ImmersiveReader v-if="immersiveOpen && kind === 'gallery' && data" :gallery="data" :fetch-source="fetchSource"  :favorite="isFavorite" :return-label="fromInbox ? '返回订阅中心' : fromSearch ? '返回搜索结果' : ''" @favorite="toggleFavorite" @return="returnToList" @close="closeReader"/>
    <component :is="GalleryDownloadDialog" v-if="GalleryDownloadDialog" ref="galleryDownloadDialog" :fetch-source="fetchSource"/>
  </div>
</template>


<style scoped>
.expand-tags { padding:8px; background:none; border:0; color:var(--text-secondary); cursor:pointer; font-size:var(--fs-caption); }
.expand-tags { color:var(--interaction); font-weight:600; }
.detail-tags-panel .detail-tag-groups.all-tags { max-height:none; height:auto; overflow:visible; }
.detail-overview-body:has(.all-tags),.detail-tags-panel:has(.all-tags) { max-height:none; height:auto; overflow:visible; }
.floating-read { position:fixed; right:18px; bottom:18px; z-index:24; border-radius:12px; box-shadow:0 5px 20px #0003; }
.resume-tile { outline:2px solid var(--interaction); outline-offset:2px; position:relative; }
.resume-label { position:absolute; top:4px; left:4px; background:var(--interaction); color:var(--paper-0); padding:3px 6px; border-radius:5px; font-size:11px; z-index:1; }

.similar-dialog { width: min(540px, calc(100% - 28px)); }
.similar-form { display: grid; gap: var(--space-3); padding: var(--space-4); }
.similar-options { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); max-height: 35vh; overflow: auto; border: 1px solid var(--border); border-radius: var(--radius-3); margin: 0; padding: var(--space-3); }
.similar-presets { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.similar-option { display: inline-flex; align-items: center; gap: var(--space-2); }
.similar-option button { color: var(--text-secondary); background: transparent; border: 0; cursor: pointer; }
.similar-option button[aria-pressed="true"] { color: var(--text-primary); text-decoration: underline; }
.similar-form textarea { min-width: 0; padding: var(--space-2); resize: vertical; color: var(--text-primary); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-3); font: inherit; }
.similar-form > button { justify-self: end; }
</style>
