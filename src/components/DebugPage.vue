<!--
  [INPUT]: 使用 /fetch、源站地址规则、站点模式、搜索解析器、复用搜索框与首页搜索视图样式。
  [OUTPUT]: 支持网址与搜索两种调试入口、固定 Extended 布局，展示 EH/EX/融合三种站点请求状态、固定并排原始响应占位槽位和四模式分页预览。
  [POS]: /debug 按需挂载，复用全站导航和配置浮层。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onMounted, reactive, ref, shallowRef} from 'vue';
import SiteHeader from './SiteHeader.vue';
import LoadingIndicator from './LoadingIndicator.vue';
import TorrentDropdown from './TorrentDropdown.vue';
import UiIcon from './UiIcon.vue';
import SearchBox from './SearchBox.vue';
import {openPageSettings} from '../settingsOverlay.js';
import {parseGallery} from '../lib/parseGallery.js';
import {mergeFusionSides, normalizeSiteMode, runFusionSides, siteLabels, siteModeLabels, siteModes} from '../lib/fusionSearch.js';
import {defaultPreferences, defaultSearchDisplay, normalizeSearchView, preferencesKey, searchDisplayKey, searchViewValues} from '../lib/configuration.js';
import {displayImageUrl, sourceUrl} from '../lib/sourceSite.js';
import {readLoadingStyle} from '../lib/loadingStyle.js';
import {buildTagSearchIndex} from '../lib/tagSearchIndex.js';
import {readTagCache} from '../lib/tagTranslations.js';

document.title = '响应调试 · Gallery Lens';

const responseSites = ['eh', 'ex'];
const invalidAddress = '请输入有效的 E-Hentai 或 ExHentai 地址';
const paginationOptions = [
  {key: 'first', label: '首页', icon: 'first'},
  {key: 'prev', label: '上一页', icon: 'previous'},
  {key: 'next', label: '下一页', icon: 'next'},
  {key: 'last', label: '末页', icon: 'last'},
];
const viewOptions = [
  {value: 'thumbnail', label: '缩略图', icon: 'grid', size: 16, ariaLabel: '缩略图模式'},
  {value: 'waterfall', label: '瀑布流', icon: 'columns', size: 17, ariaLabel: '瀑布流模式'},
  {value: 'expanded', label: '扩展', icon: 'list', size: 17, ariaLabel: '扩展模式'},
  {value: 'minimal', label: '最小化', icon: 'rows', size: 16, ariaLabel: '最小化模式'},
];

function readSaved() {
  try {
    const preferences = {...defaultPreferences, ...JSON.parse(localStorage.getItem(preferencesKey) || '{}')};
    const display = JSON.parse(localStorage.getItem(searchDisplayKey) || '{}');
    const view = normalizeSearchView(display.view);
    return {
      siteMode: normalizeSiteMode(preferences.siteMode, preferences.useEx === true),
      view: searchViewValues.includes(view) ? view : 'thumbnail',
      columns: preferences.searchColumns,
      relativeTime: preferences.relativeTime !== false,
      tagSuggestions: preferences.tagSuggestions !== false,
    };
  } catch {
    return {siteMode: 'eh', view: 'thumbnail', columns: defaultPreferences.searchColumns, relativeTime: true, tagSuggestions: true};
  }
}

const saved = readSaved();
const siteMode = ref(saved.siteMode);
const fallbackSite = ref('');
const debugMode = ref('url');
const debugQuery = ref('');
const debugFilters = reactive({...defaultSearchDisplay.filters});
const debugCategoryMask = ref(0);
const debugFiltersOpen = ref(false);
const tagIndex = shallowRef([]);
const address = ref(sourceUrl('/?f_search=AHY', saved.siteMode === 'ex'));
const cookie = ref('');
const loading = ref(false);
const loadingStyle = ref(readLoadingStyle());
const summary = ref('尚未发送请求');
const error = ref('');
const responses = shallowRef([]);
const responseBySite = computed(() => Object.fromEntries(responses.value.map(entry => [entry.key, entry])));
const gallery = shallowRef(null);
const view = ref(saved.view);
const heading = ref(null);
const fusionHistory = shallowRef([]);
let fusionSeen = [];
let fusionHome = null;
let requestVersion = 0;

const siteModeHint = computed(() => siteMode.value === 'fusion'
  ? '融合模式同时请求 E-Hentai 与 ExHentai，先到先展示，双方完成后按 EH 优先合并，仅 EX 收录的条目带光晕边框。'
  : `请求将发往 ${siteLabels[siteMode.value]}，切换站点会自动改写地址域名。`);

function selectSiteMode(mode) {
  if (siteMode.value === mode) return;
  siteMode.value = mode;
  fallbackSite.value = '';
  const rewritten = sourceUrl(address.value, mode === 'ex');
  if (rewritten) address.value = rewritten;
  requestVersion++;
  loading.value = false;
  error.value = '';
  summary.value = '尚未发送请求';
  responses.value = [];
  gallery.value = null;
  fusionHistory.value = [];
  fusionSeen = [];
  fusionHome = null;
}

async function requestPage(url, site, {signal} = {}) {
  const started = performance.now();
  const response = await fetch('/fetch', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({url, cookie: cookie.value.trim(), userAgent: navigator.userAgent, extended: true}),
    signal,
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`代理返回 HTTP ${response.status}，请检查 /fetch 服务`);
  }
  const result = await response.json();
  if (result.error || typeof result.body !== 'string') throw new Error(result.error || '代理响应缺少正文');
  const headers = Object.entries(result.headers || {})
    .filter(([name]) => !/^(set-cookie|cookie|authorization|proxy-authorization)$/i.test(name))
    .map(([name, value]) => `${name}: ${value}`).join('\n');
  const parsed = parseGallery(result.body, url);
  return {
    key: site,
    label: siteLabels[site],
    url,
    statusLabel: `HTTP ${result.status}${result.reason ? ` ${result.reason}` : ''}`,
    duration: Math.round(performance.now() - started),
    parsed,
    ban: parsed.ban || '',
    text: `响应头\n${headers || '（无响应头）'}\n\n响应正文（${result.body.length.toLocaleString()} 个字符）\n${result.body}`,
  };
}

function beginRequest() {
  loadingStyle.value = readLoadingStyle();
  loading.value = true;
  error.value = '';
  summary.value = '正在请求…';
  responses.value = [];
  gallery.value = null;
}

async function loadSingle(url, site) {
  const version = ++requestVersion;
  beginRequest();
  try {
    const entry = await requestPage(url, site);
    if (version !== requestVersion) return;
    responses.value = [entry];
    gallery.value = {
      fusion: false,
      items: entry.parsed.items,
      total: entry.parsed.total,
      approximate: entry.parsed.approximate,
      hasTable: entry.parsed.hasTable,
      noResults: entry.parsed.noResults,
      ban: entry.ban,
      pages: entry.parsed.pages,
    };
    summary.value = `${entry.statusLabel} · ${url} · ${entry.duration} ms`;
  } catch (failure) {
    if (version !== requestVersion) return;
    error.value = failure.message;
    summary.value = '请求失败';
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

function captureFusion() {
  return {responses: responses.value, gallery: gallery.value, seen: [...fusionSeen], summary: summary.value};
}

function restoreFusion(snapshot) {
  responses.value = snapshot.responses;
  gallery.value = snapshot.gallery;
  fusionSeen = [...snapshot.seen];
  summary.value = snapshot.summary;
  error.value = '';
}

async function loadFusion(target, {resetHistory = false, recordHistory = false} = {}) {
  const version = ++requestVersion;
  const previous = recordHistory ? captureFusion() : null;
  if (resetHistory) {
    fusionHistory.value = [];
    fusionSeen = [];
    fusionHome = null;
  }
  const baseSeen = [...fusionSeen];
  beginRequest();
  const planned = {eh: target.eh || '', ex: target.ex || ''};
  const render = (settled, pending) => {
    if (version !== requestVersion) return null;
    const ehEntry = settled.eh?.status === 'fulfilled' ? settled.eh.value : null;
    const exEntry = settled.ex?.status === 'fulfilled' ? settled.ex.value : null;
    if (!ehEntry && !exEntry) return null;
    const usable = entry => Boolean(entry && !entry.error && !entry.ban && /^HTTP 200\b/.test(entry.statusLabel || ''));
    const ehUsable = usable(ehEntry);
    const exUsable = usable(exEntry);
    const failures = responseSites.filter(site => settled[site] && (settled[site].status !== 'fulfilled' || !usable(settled[site].value)))
      .map(site => `${siteLabels[site]}：${settled[site].error?.message || settled[site].value?.statusLabel || '请求失败'}`);
    const entries = responseSites.filter(site => planned[site]).map(site => {
      const outcome = settled[site];
      if (!outcome) return {key: site, label: siteLabels[site], url: planned[site], pending: true};
      return outcome.status === 'fulfilled'
        ? outcome.value
        : {key: site, label: siteLabels[site], url: planned[site], error: outcome.error?.message || '请求失败'};
    });
    responses.value = entries;
    if (!ehUsable && !exUsable && pending.length) return null;
    const isFallback = !pending.length && failures.length === 1 && ehUsable !== exUsable;
    const survivor = ehUsable ? 'eh' : 'ex';
    const survivorParsed = isFallback ? (survivor === 'eh' ? ehEntry.parsed : exEntry.parsed) : null;
    const merged = mergeFusionSides({eh: ehUsable ? ehEntry.parsed : null, ex: exUsable ? exEntry.parsed : null, seen: baseSeen});
    fusionSeen = merged.seen;
    gallery.value = {
      fusion: !isFallback,
      items: merged.items,
      total: isFallback ? survivorParsed.total : merged.total,
      approximate: isFallback ? survivorParsed.approximate : merged.approximate,
      hasTable: merged.hasTable,
      noResults: merged.noResults,
      ban: merged.ban,
      pages: isFallback
        ? survivorParsed.pages
        : {next: merged.next.eh || merged.next.ex ? merged.next : '', last: merged.last.eh || merged.last.ex ? merged.last : ''},
    };
    fallbackSite.value = isFallback ? survivor : '';
    const detail = entries.filter(entry => !entry.pending).map(entry => entry.error
      ? `${entry.label} 失败：${entry.error}`
      : `${entry.label} ${entry.statusLabel} · ${entry.duration} ms`);
    const waiting = pending.length ? ` · 等待 ${pending.map(site => siteLabels[site]).join('、')} 响应` : '';
    const note = isFallback ? ` · 已回退到 ${siteLabels[survivor]} 单站` : '';
    summary.value = detail.join(' · ') + waiting + note;
    error.value = isFallback ? '' : (failures.length ? failures.join('；') : '');
    loading.value = pending.length > 0;
    return {merged, failures, pending};
  };
  const {outcomes, failures} = await runFusionSides({
    targets: planned,
    loadSide: (site, url, {signal}) => requestPage(url, site, {signal}),
    onSide: ({outcomes: settled, pending}) => render(settled, pending),
    isCurrent: () => version === requestVersion,
  });
  if (version !== requestVersion) return false;
  const result = render(outcomes, []);
  if (!result) {
    error.value = failures.join('；') || '请求失败';
    summary.value = '请求失败';
    loading.value = false;
    return false;
  }
  if (resetHistory) {
    fusionHome = captureFusion();
  } else if (recordHistory && previous) {
    fusionHistory.value = [...fusionHistory.value, previous];
  }
  return true;
}

async function sendRequest() {
  if (loading.value) return;
  const raw = address.value.trim();
  if (siteMode.value === 'fusion') {
    const base = sourceUrl(raw, false);
    if (!base) {
      error.value = invalidAddress;
      return;
    }
    address.value = base;
    await loadFusion({eh: base, ex: sourceUrl(base, true)}, {resetHistory: true});
    return;
  }
  const url = sourceUrl(raw, siteMode.value === 'ex');
  if (!url) {
    error.value = invalidAddress;
    return;
  }
  address.value = url;
  await loadSingle(url, siteMode.value);
}

function debugFromSearch(url) {
  address.value = url;
  void sendRequest();
}

onMounted(() => {
  const plainText = html => {
    const text = String(html || '');
    if (!/[<&]/.test(text)) return text.replace(/\s+/g, ' ').trim();
    return new DOMParser().parseFromString(text, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  };
  void readTagCache()
    .then(cache => buildTagSearchIndex(cache.translations || {}, {plainText}))
    .then(index => { if (index) tagIndex.value = index; })
    .catch(() => {});
});

function pageAvailable(key) {
  const current = gallery.value;
  if (!current?.pages) return false;
  if (current.fusion && (key === 'first' || key === 'prev')) return fusionHistory.value.length > 0;
  return Boolean(current.pages[key]);
}

function goTo(key) {
  if (loading.value || !pageAvailable(key)) return;
  const current = gallery.value;
  heading.value?.scrollIntoView({block: 'start'});
  if (!current.fusion) {
    void loadSingle(current.pages[key], fallbackSite.value || siteMode.value);
    return;
  }
  if (key === 'prev' || key === 'first') {
    const snapshot = key === 'first' ? fusionHome : fusionHistory.value.at(-1);
    fusionHistory.value = key === 'first' ? [] : fusionHistory.value.slice(0, -1);
    if (snapshot) restoreFusion(snapshot);
    return;
  }
  void loadFusion(current.pages[key], {recordHistory: true});
}

function ratingStyle(item) {
  return {backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition};
}

function formatPublished(published) {
  if (!published || !saved.relativeTime) return published || '时间未知';
  const date = new Date(published.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return published;
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < -5 || minutes >= 30 * 24 * 60) return published.slice(0, 10);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return `${Math.floor(minutes / 1440)} 天前`;
}

function publishedIso(published) {
  return published ? published.replace(' ', 'T') : undefined;
}

function pageBadge(item) {
  return item.pages?.match(/^\d+/)?.[0] || '?';
}
</script>

<template>
  <div class="app-shell search-shell debug-shell">
    <SiteHeader @settings="openPageSettings()" />
    <main class="debug-main">
      <header class="debug-heading">
        <h1>响应调试</h1>
        <p>支持网址与搜索两种调试方式，固定携带 Extended 布局，查看原始响应并用与搜索页一致的四种展示模式预览解析结果。</p>
      </header>

      <section class="debug-section">
        <div class="debug-form">
          <div class="debug-label-row">
            <div class="site-choice" role="group" aria-label="调试方式">
              <button type="button" :aria-pressed="debugMode === 'url'" @click="debugMode = 'url'">网址调试</button>
              <button type="button" :aria-pressed="debugMode === 'search'" @click="debugMode = 'search'">搜索调试</button>
            </div>
            <div class="site-choice" role="group" aria-label="访问站点">
              <button v-for="mode in siteModes" :key="mode" type="button" :aria-pressed="siteMode === mode"
                      :title="mode === 'fusion' ? '融合 EH 与 EX' : mode === 'ex' ? 'ExHentai' : 'E-Hentai'"
                      @click="selectSiteMode(mode)">{{ siteModeLabels[mode] }}</button>
            </div>
          </div>
          <div v-if="debugMode === 'url'" class="search-hero debug-search-hero">
            <form class="search-form" @submit.prevent="sendRequest">
              <label class="sr-only" for="debug-url">请求地址</label>
              <UiIcon class="search-icon" name="external" :size="20" />
              <input id="debug-url" v-model.trim="address" type="url" required spellcheck="false" autocomplete="off"
                     placeholder="https://e-hentai.org/?f_search=..." />
              <div class="search-actions">
                <button type="submit" class="primary-button" :disabled="loading">
                  <span class="search-caption">{{ loading ? '请求中…' : '发起调试' }}</span> <UiIcon name="arrow-right" :size="17" />
                </button>
              </div>
            </form>
          </div>
          <div v-else class="search-hero debug-search-hero">
            <SearchBox v-model:query="debugQuery" v-model:expanded="debugFiltersOpen" :filters="debugFilters"
                       :category-mask="debugCategoryMask" @update:category-mask="debugCategoryMask = $event"
                       :tag-index="tagIndex" :tag-suggestions="saved.tagSuggestions" :use-ex="siteMode === 'ex'"
                       :loading="loading" submit-label="发起调试" loading-label="请求中…" id-prefix="debug-search"
                       @submit="debugFromSearch" />
          </div>
          <p class="debug-hint">请求始终携带 Extended 布局（sl=dm_2）。{{ siteModeHint }}站点选择只影响本页调试。</p>
          <details class="debug-cookie">
            <summary><UiIcon name="chevron-down" :size="14" />Cookie 请求头的值（可选）</summary>
            <textarea id="debug-cookie" v-model="cookie" rows="2" spellcheck="false" autocomplete="off"
                      aria-label="Cookie 请求头的值"
                      placeholder="cf_clearance=...; ipb_member_id=...; ipb_pass_hash=..." />
            <p class="debug-hint">留空时优先使用浏览器配置，再使用本地配置；手动输入不会保存。</p>
          </details>
        </div>
        <div class="debug-status" role="status" aria-live="polite">
          <LoadingIndicator v-if="loading" :variant="loadingStyle" /><span>{{ summary }}</span>
        </div>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      </section>

      <section class="debug-section">
        <header class="debug-section-heading">
          <h2>原始响应</h2>
          <p>已过滤 Cookie、鉴权等敏感响应头，正文完整保留。</p>
        </header>
        <div class="debug-responses">
          <article v-for="site in responseSites" :key="site" class="debug-response">
            <header class="debug-response-heading">
              <div>
                <strong>{{ siteLabels[site] }}</strong>
                <template v-if="responseBySite[site]?.pending">
                  <span class="debug-response-pending">等待响应…</span>
                </template>
                <template v-else-if="responseBySite[site]">
                  <span v-if="responseBySite[site].statusLabel">{{ responseBySite[site].statusLabel }} · {{ responseBySite[site].duration }} ms</span>
                  <span v-if="responseBySite[site].error || responseBySite[site].ban" class="debug-response-error">{{ responseBySite[site].error || responseBySite[site].ban }}</span>
                </template>
                <span v-else class="debug-response-pending">等待请求</span>
              </div>
              <a v-if="responseBySite[site]?.url" :href="responseBySite[site].url" target="_blank" rel="noopener noreferrer">打开请求地址<UiIcon name="external" :size="13" /></a>
            </header>
            <pre v-if="responseBySite[site] && !responseBySite[site].error && !responseBySite[site].pending" tabindex="0"
                 :aria-label="`响应源码 · ${siteLabels[site]}`">{{ responseBySite[site].text }}</pre>
            <pre v-else class="is-placeholder" :aria-label="`${siteLabels[site]} 响应占位`">{{ responseBySite[site]?.pending ? `正在等待 ${siteLabels[site]} 响应…` : responseBySite[site]?.error ? '请求失败，请查看上方提示后重试' : `尚未向 ${siteLabels[site]} 发送请求，发起调试后响应内容会显示在这里。` }}</pre>
          </article>
        </div>
      </section>

      <section class="debug-section">
        <div class="results-heading debug-results-heading">
          <div>
            <div class="results-summary">
              <div class="debug-results-title">
                <div class="results-title-row">
                  <h2 ref="heading">内容展示 <span v-if="gallery && gallery.total != null" class="total-pill">{{ gallery.approximate ? '约 ' : '' }}{{ gallery.total.toLocaleString() }} 条</span></h2>
                </div>
                <small v-if="gallery" class="page-count">{{ gallery.fusion ? '融合合并 · ' : '' }}本页 {{ gallery.items.length }} 条</small>
              </div>
            </div>
          </div>
          <nav class="pagination" aria-label="结果分页">
            <button v-for="page in paginationOptions" :key="page.key" type="button" :disabled="loading || !pageAvailable(page.key)"
                    :aria-label="page.label" :title="page.label" @click="goTo(page.key)"><UiIcon :name="page.icon" :size="15" /></button>
          </nav>
          <div class="view-switch" :data-view="view" role="group" aria-label="展示形式">
            <button v-for="option in viewOptions" :key="option.value" type="button" :aria-pressed="view === option.value"
                    :aria-label="option.ariaLabel" :title="option.ariaLabel" @click="view = option.value">
              <UiIcon :name="option.icon" :size="option.size" /> <span>{{ option.label }}</span>
            </button>
          </div>
        </div>
        <p v-if="!gallery" class="debug-placeholder">请求完成后展示 .itg.glte 表格的内容</p>
        <p v-else-if="gallery.ban" class="debug-ban" role="alert"><UiIcon name="alert" :size="16" />{{ gallery.ban }}</p>
        <p v-else-if="gallery.noResults" class="debug-placeholder">没有匹配结果</p>
        <p v-else-if="!gallery.hasTable" class="debug-placeholder">未找到 .itg.glte 表格，请检查原始响应后重试。</p>
        <p v-else-if="!gallery.items.length" class="debug-placeholder">本页没有解析到图库条目</p>
        <template v-else>
          <p v-if="gallery.fusion && gallery.items.some(item => item.exclusive)" class="debug-legend">光晕边框条目仅由 ExHentai 收录</p>
          <div class="gallery debug-gallery" :class="view" :style="view === 'thumbnail' ? {'--thumb-columns': saved.columns} : undefined">
            <div v-if="view === 'minimal'" class="minimal-header" aria-hidden="true"><span>类型</span><span>日期</span><span>评分 / 种子</span><span>标题 / 关键信息</span><span>页数</span></div>
            <article v-for="(item, index) in gallery.items" :key="item.url || index" class="gallery-item" :class="{'is-exclusive': item.exclusive}">
              <template v-if="view === 'minimal'">
                <div class="minimal-category"><span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span></div>
                <time :datetime="publishedIso(item.published)" :title="item.published" class="minimal-date">{{ formatPublished(item.published) }}</time>
                <div class="minimal-meta">
                  <span v-if="item.ratingPosition" :style="ratingStyle(item)" aria-label="站点星级" class="rating-stars" role="img"></span>
                  <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link" label="种子" :icon-size="13" />
                  <span v-else class="no-torrent">暂无种子</span>
                </div>
                <div class="minimal-content">
                  <h3 class="item-title"><a :href="item.url || undefined" target="_blank" rel="noopener noreferrer" :title="item.title">{{ item.title }}</a></h3>
                  <div v-if="item.tagGroups.length" class="minimal-tags"><span v-for="group in item.tagGroups" :key="group.label"><b>{{ group.label }}：</b><template
                    v-for="(tag, tagIndex) in group.values" :key="tag.key || tag.original">{{ tag.original }}<template v-if="tagIndex < group.values.length - 1"> · </template></template></span></div>
                  <div class="minimal-preview" aria-hidden="true"><img v-if="item.image" :src="displayImageUrl(item.image)" alt="" loading="lazy" decoding="async" /><span v-else>无封面</span></div>
                </div>
                <div class="minimal-pages">{{ item.pages || '页数未知' }}</div>
              </template>
              <template v-else>
                <a class="item-image" :aria-label="`封面：${item.title}`" :href="item.url || undefined" target="_blank" rel="noopener noreferrer">
                  <img v-if="view === 'thumbnail' && item.image" class="item-image-matte" :src="displayImageUrl(item.image)" alt="" aria-hidden="true" loading="lazy" decoding="async" />
                  <img v-if="item.image" :src="displayImageUrl(item.image)" :alt="item.title" loading="lazy" decoding="async" />
                  <span v-else class="missing-image"><UiIcon name="image" :size="24" /> 无封面</span>
                  <template v-if="view === 'thumbnail'">
                    <span class="cover-pages">{{ pageBadge(item) }} 页</span>
                    <span v-if="item.ratingPosition" class="cover-rating rating-stars" role="img" aria-label="站点星级" :style="ratingStyle(item)"></span>
                  </template>
                </a>
                <h3 class="item-title"><a :href="item.url || undefined" target="_blank" rel="noopener noreferrer" :title="item.title">{{ item.title }}</a></h3>
                <div class="item-main">
                  <span class="category" :data-category="item.category" :title="item.category">{{ item.category }}</span>
                  <span v-if="view !== 'thumbnail' && item.ratingPosition" class="rating-stars" role="img" aria-label="站点星级" :style="ratingStyle(item)"></span>
                </div>
                <div class="item-details">
                  <span v-if="view === 'thumbnail' && item.uploader" class="card-uploader" :title="item.uploader">{{ item.uploader }}</span>
                  <time :datetime="publishedIso(item.published)" :title="item.published"><UiIcon :size="14" name="calendar" />{{ view !== 'thumbnail' ? (item.published || '时间未知') : formatPublished(item.published) }}</time>
                  <span v-if="view !== 'thumbnail'" :title="item.pages" class="item-pages"><UiIcon :size="14" name="book" />{{ item.pages || '页数未知' }}</span>
                  <TorrentDropdown v-if="item.torrentUrl" :item="item" class="torrent-link item-torrent" label="种子" title="打开种子" :icon-size="14" />
                  <span v-else class="no-torrent item-torrent"><UiIcon :size="14" name="download" />暂无种子</span>
                </div>
                <div class="item-extra">
                  <a v-if="item.uploaderUrl" :href="item.uploaderUrl" target="_blank" rel="noopener noreferrer">上传者：{{ item.uploader }}</a>
                  <div v-for="group in item.tagGroups" :key="group.label" class="tag-group"><span>{{ group.label }}</span><div><span v-for="tag in group.values" :key="tag.key || tag.original" class="tag" :title="tag.key || tag.original">{{ tag.original }}</span></div></div>
                </div>
              </template>
            </article>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>

<style scoped>
.debug-main { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-5); padding-block: var(--space-4) var(--space-6); overflow-wrap: anywhere; }
.debug-heading h1 { margin: 0; font-family: var(--font-heading); line-height: var(--lh-heading); }
.debug-heading p { margin: var(--space-1) 0 0; color: var(--text-secondary); font-size: var(--fs-caption); line-height: var(--lh-body); }
.debug-section { min-width: 0; }
.debug-section + .debug-section { padding-top: var(--space-5); border-top: 1px solid var(--border); }
.debug-form { display: grid; gap: var(--space-2); }
.debug-label-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-2); }
.debug-search-hero { padding: var(--space-1) 0 0; }
.debug-hint { margin: 0; color: var(--text-secondary); font-size: var(--fs-caption); line-height: var(--lh-body); }
.debug-cookie { color: var(--text-secondary); font-size: var(--fs-caption); }
.debug-cookie summary { display: inline-flex; align-items: center; gap: var(--space-1); padding: 4px 0; cursor: pointer; list-style: none; }
.debug-cookie summary::-webkit-details-marker { display: none; }
.debug-cookie summary svg { transition: rotate var(--dur-1) var(--ease-out); }
.debug-cookie[open] summary svg { rotate: 180deg; }
.debug-cookie textarea { width: 100%; margin-top: var(--space-1); padding: 10px var(--space-3); border: 1px solid var(--border); border-radius: 6px; background: var(--paper-1); color: var(--text-primary); font: inherit; resize: vertical; }
.debug-cookie .debug-hint { margin-top: var(--space-1); }
.debug-status { display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-3); color: var(--text-secondary); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.debug-section > .form-error { margin: var(--space-2) 0 0; }
.debug-section-heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--space-1) var(--space-3); margin-bottom: var(--space-2); }
.debug-section-heading h2 { margin: 0; font-family: var(--font-heading); line-height: var(--lh-heading); }
.debug-section-heading p { margin: 0; color: var(--text-secondary); font-size: var(--fs-caption); }
pre { margin: 0; padding: 10px var(--space-3); border-radius: 6px; background: var(--paper-1); color: var(--text-primary); max-height: 40vh; overflow: auto; white-space: pre-wrap; font: var(--fs-caption)/1.6 var(--font-mono); }
.debug-responses { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.debug-responses pre { height: 36vh; }
.debug-responses pre.is-placeholder { display: flex; align-items: center; justify-content: center; text-align: center; color: var(--text-secondary); }
.debug-response-pending { color: var(--text-secondary); }
@media (max-width: 720px) {
  .debug-responses { grid-template-columns: minmax(0, 1fr); }
  .debug-responses pre { height: 28vh; }
}
.debug-response-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-2); color: var(--text-secondary); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.debug-response-heading > div { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--space-2); }
.debug-response-heading strong { color: var(--text-primary); }
.debug-response-heading a { display: inline-flex; align-items: center; gap: var(--space-1); color: var(--text-accent); font-weight: var(--weight-bold); text-decoration: none; }
.debug-response-heading a:hover { text-decoration: underline; }
.debug-response-error { color: var(--text-danger); }
.debug-results-heading { margin-bottom: var(--space-3); }
.debug-results-title { min-width: 0; }
.debug-results-heading h2 { margin: 0; font-size: var(--fs-section); }
.debug-placeholder { margin: 0; padding: var(--space-5) var(--space-3); color: var(--text-secondary); font-size: var(--fs-body); text-align: center; }
.debug-ban { display: flex; align-items: center; gap: var(--space-2); margin: 0; padding: var(--space-3) 0; color: var(--text-danger); font-size: var(--fs-body); }
.debug-legend { margin: 0 0 var(--space-3); color: var(--text-secondary); font-size: var(--fs-caption); }
.debug-gallery { margin-top: var(--space-2); }
</style>
