// [INPUT]: 依赖源站地址、主题配色和浏览器存储。
// [OUTPUT]: 提供搜索历史、阅读方向、隐私与快捷导航偏好、手机单列偏好、站点模式、配置默认值、目录浏览偏好、校验及导入导出。
// [POS]: 系统配置与各页面共享的持久化契约。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {sourceHosts, sourceOrigin} from './sourceSite.js';
import {defaultPalette, paletteOptions} from './palettes.js';
import {normalizeSiteMode, siteModes} from './fusionSearch.js';

export const preferencesKey = 'gallery-lens.preferences';
export const searchDisplayKey = 'gallery-lens.search-display';
export const searchPageSizes = [25, 50, 100];
export const searchColumnCounts = [5, 6, 7, 8, 9, 10];
export const themeValues = ['system', 'light', 'dark', 'immersive'];
export const ambientStrengthRange = {min: 0, max: 100};
export const defaultPreferences = { onboardingSeen: false, quickLinkSmartSort: false, searchHistory: true, readerRTL: false, hidePrivateTitles: false, hidePrivateRecent: true, hidePrivateInbox: true, searchPageSize: 25, searchColumns: 5, mobileSingleColumn: false, searchAutoLoad: true, translateTags: true, tagDetails: true, tagSuggestions: true, relativeTime: true, autoUpdate: true, updateHours: 24, gallerySeamlessBrowse: true, immersivePreload: true, immersivePreloadCount: 20, immersivePreloadBeforeCount: 10, immersiveSaveProgress: false, immersiveImageSnap: false, loadingStyle: 'spinner', theme: 'system', palette: defaultPalette, ambientStrength: 70, siteMode: 'eh', useEx: false, privacyMode: false, useLowFidelityPreview: false };
export const searchViewValues = ['thumbnail', 'waterfall', 'expanded', 'minimal'];
export const defaultSearchDisplay = {view: 'thumbnail', filters: {advanced: false, f_sh: false, f_sto: false, f_spf: '', f_spt: '', f_srdd: '', f_sfl: false, f_sfu: false, f_sft: false}};

// 旧版「扩展」已更名为「瀑布流」，历史存档中的 extended 需迁移到 waterfall。
export function normalizeSearchView(view) {
  return view === 'extended' ? 'waterfall' : view;
}
const galleryKeys = {pageSize: 'gallery-lens.gallery-page-size', columns: 'gallery-lens.gallery-columns', commentsCollapsed: 'gallery-lens.comments-collapsed'};

// Initialize only missing configuration; never copy session state, credentials or caches.
export function initializeConfiguration(storage) {
  const saved = JSON.parse(storage.getItem(preferencesKey) || '{}');
  // 已下线的第一代配色直接回落到石墨灰，避免旧存档在读取校验时整份失败。
  if (saved.palette !== undefined && !paletteOptions.some(option => option.value === saved.palette)) saved.palette = defaultPalette;
  if (saved.theme !== undefined && !themeValues.includes(saved.theme)) saved.theme = 'system';
  if (saved.siteMode === undefined) saved.siteMode = normalizeSiteMode(saved.siteMode, saved.useEx === true);
  else if (saved.useEx === true && saved.siteMode === 'eh') saved.siteMode = 'ex';
  saved.useEx = saved.siteMode === 'ex';
  storage.setItem(preferencesKey, JSON.stringify({...defaultPreferences, ...saved}));
  const defaults = {'gallery-lens.quick-links': '[]', [searchDisplayKey]: JSON.stringify(defaultSearchDisplay), [galleryKeys.pageSize]: '20', [galleryKeys.columns]: '10', [galleryKeys.commentsCollapsed]: '0'};
  for (const [key, value] of Object.entries(defaults)) if (storage.getItem(key) === null) storage.setItem(key, value);
}

export function normalizeConfiguration(input) {
  const invalid = () => { throw new Error('配置文件格式或选项无效，请选择本系统导出的配置文件'); };
  if (input?.format !== 'gallery-lens.configuration' || input.version !== 1) invalid();
  const preferences = {};
  const options = {searchPageSize: searchPageSizes, searchColumns: searchColumnCounts, updateHours: [6, 24, 168], immersivePreloadCount: [10, 20, 40, 60], immersivePreloadBeforeCount: [0, 5, 10, 20], loadingStyle: ['spinner', 'skeleton', 'progress', 'dots'], theme: themeValues, palette: paletteOptions.map(option => option.value), siteMode: siteModes};
  for (const [key, fallback] of Object.entries(defaultPreferences)) {
    const value = ['theme', 'palette', 'searchPageSize', 'searchColumns', 'mobileSingleColumn', 'searchAutoLoad', 'onboardingSeen', 'quickLinkSmartSort', 'searchHistory', 'readerRTL', 'hidePrivateTitles', 'hidePrivateRecent', 'hidePrivateInbox', 'gallerySeamlessBrowse'].includes(key) && input.preferences?.[key] === undefined ? fallback
      : key === 'siteMode' && input.preferences?.[key] === undefined ? normalizeSiteMode(input.preferences?.siteMode, input.preferences?.useEx === true)
      : input.preferences?.[key];
    if (options[key] ? !options[key].includes(value) : typeof value !== typeof fallback) invalid();
    preferences[key] = value;
  }
  if (preferences.useEx && preferences.siteMode === 'eh') preferences.siteMode = 'ex';
  preferences.useEx = preferences.siteMode === 'ex';
  if (!Number.isInteger(preferences.ambientStrength) || preferences.ambientStrength < ambientStrengthRange.min || preferences.ambientStrength > ambientStrengthRange.max) invalid();
  if (!Array.isArray(input.quickLinks) || input.quickLinks.length > 500) invalid();
  const quickLinks = input.quickLinks.map((item, index) => {
    if (typeof item?.label !== 'string' || !item.label.trim() || item.label.length > 200 || typeof item.url !== 'string') invalid();
    let url;
    try { url = /^(?:\/(?!\/)|\?)/.test(item.url) ? new URL(item.url, sourceOrigin()) : new URL(item.url); } catch { invalid(); }
    if (url.protocol !== 'https:' || !sourceHosts.includes(url.hostname) || url.username || url.password || url.hash || (url.port && url.port !== '443')) invalid();
    if (item.sortOrder !== undefined && (!Number.isSafeInteger(item.sortOrder) || item.sortOrder < 1)) invalid();
    return {label: item.label.trim(), url: url.pathname + url.search, sortOrder: item.sortOrder ?? index + 1};
  }).sort((a, b) => a.sortOrder - b.sortOrder).map((item, index) => ({...item, sortOrder: index + 1}));
  const gallery = input.gallery;
  if (!gallery || ![20, 40, 60, 80, 100].includes(gallery.pageSize) || !Number.isInteger(gallery.columns) || gallery.columns < 2 || gallery.columns > 10 || typeof gallery.commentsCollapsed !== 'boolean') invalid();
  const search = input.search;
  const searchView = normalizeSearchView(search?.view);
  if (!searchViewValues.includes(searchView)) invalid();
  const filters = {};
  for (const [key, fallback] of Object.entries(defaultSearchDisplay.filters)) {
    const value = search.filters?.[key];
    if (typeof value !== typeof fallback || (typeof value === 'string' && value.length > 100)) invalid();
    filters[key] = value;
  }
  return {format: 'gallery-lens.configuration', version: 1, preferences, quickLinks, gallery: {pageSize: gallery.pageSize, columns: gallery.columns, commentsCollapsed: gallery.commentsCollapsed}, search: {view: searchView, filters}};
}

export function readConfiguration(storage, quickLinks, search) {
  return normalizeConfiguration({format: 'gallery-lens.configuration', version: 1,
    preferences: {...defaultPreferences, ...JSON.parse(storage.getItem(preferencesKey) || '{}')}, quickLinks, search,
    gallery: {pageSize: Number(storage.getItem(galleryKeys.pageSize) ?? 20), columns: Number(storage.getItem(galleryKeys.columns) ?? 10), commentsCollapsed: storage.getItem(galleryKeys.commentsCollapsed) === '1'}});
}

export function writeConfiguration(storage, configuration) {
  const config = normalizeConfiguration(configuration);
  const entries = {[preferencesKey]: JSON.stringify(config.preferences), 'gallery-lens.quick-links': JSON.stringify(config.quickLinks), [searchDisplayKey]: JSON.stringify(config.search), [galleryKeys.pageSize]: String(config.gallery.pageSize), [galleryKeys.columns]: String(config.gallery.columns), [galleryKeys.commentsCollapsed]: config.gallery.commentsCollapsed ? '1' : '0'};
  const previous = Object.fromEntries(Object.keys(entries).map(key => [key, storage.getItem(key)]));
  try {
    for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
  } catch (failure) {
    for (const [key, value] of Object.entries(previous)) {
      try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { /* Preserve the original storage error. */ }
    }
    throw failure;
  }
  return config;
}
