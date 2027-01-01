// [INPUT]: 浏览器本地存储、主题控制器与配置接口。
// [OUTPUT]: 全站共享的偏好、快捷导航、我的收藏、本机书库、展示视图与 Cookie 配置状态。
// [POS]: 全局单例状态层，供首页、系统配置浮层及其他页面通用编排与引用。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {historyKey} from './searchHistory.js';
import {updatesKey} from './quickLinkUpdates.js';
import {computed, nextTick, reactive, ref, watch} from 'vue';
import {defaultPreferences, defaultSearchDisplay, preferencesKey, searchDisplayKey, searchPageSizes, searchColumnCounts, searchViewValues, normalizeSearchView} from './configuration.js';
import {privacyMode} from './privacyMode.js';
import {initializeTheme} from './theme.js';
import {normalizeLoadingStyle} from './loadingStyle.js';
import {favoritesKey, readGalleryLibrary, recentReadingKey} from './galleryLibrary.js';
import {readQuickLinks, quickLinksStorageKey, serverQuickLinks} from './quickLinks.js';
import {sourceOrigin} from './sourceSite.js';
import {clearImmersiveCache} from './immersiveCache.js';
import {clearImmersiveProgress} from './immersiveProgress.js';

const themeController = initializeTheme();

export const preferences = reactive({
  ...defaultPreferences,
  privacyMode: privacyMode.value,
  theme: themeController.preference,
  palette: themeController.palette,
  ambientStrength: themeController.ambientStrength,
});
export const quickLinks = ref([]);
export const favorites = ref([]);
export const recentReading = ref([]);
export const view = ref(defaultSearchDisplay.view);
export const filters = reactive({...defaultSearchDisplay.filters});
export const cookieConfigured = ref(false);
export const onboardingOpen = ref(false);
export let preferencesReady = false;
export let displayReady = false;
export let quickLinksLoaded = Promise.resolve(true);

export const visibleFavorites = computed(() => favorites.value.filter(item => new URL(item.url).origin === sourceOrigin(preferences.useEx)));
export const visibleRecentReading = computed(() => preferences.immersiveSaveProgress ? recentReading.value.filter(item =>
  new URL(item.url).origin === sourceOrigin(preferences.useEx) && Number.isSafeInteger(item.page) && item.page > 0 && item.page <= item.total) : []);
export const siteHomeUrl = computed(() => `${sourceOrigin(preferences.useEx)}/`);

let externalThemeSnapshot = null;
let configVersion = 0;
let initialized = false;

export function refreshLibrary() {
  try {
    favorites.value = readGalleryLibrary(localStorage, favoritesKey);
    recentReading.value = readGalleryLibrary(localStorage, recentReadingKey);
    const stored = JSON.parse(localStorage.getItem(preferencesKey));
    if (typeof stored?.immersiveSaveProgress === 'boolean') preferences.immersiveSaveProgress = stored.immersiveSaveProgress;
    preferences.gallerySeamlessBrowse = typeof stored?.gallerySeamlessBrowse === 'boolean' ? stored.gallerySeamlessBrowse : defaultPreferences.gallerySeamlessBrowse;
  } catch { /* Keep the current preference. */ }
}

export async function loadConfig() {
  const version = ++configVersion;
  try {
    const response = await fetch('/api/config');
    const data = await response.json();
    if (version === configVersion) cookieConfigured.value = Boolean(data.configured);
  } catch {
    if (version === configVersion) cookieConfigured.value = false;
  }
}

export function applySavedDisplay() {
  try {
    const saved = JSON.parse(localStorage.getItem(searchDisplayKey));
    const savedView = normalizeSearchView(saved?.view);
    if (searchViewValues.includes(savedView)) view.value = savedView;
    for (const key of Object.keys(filters)) if (typeof saved?.filters?.[key] === typeof filters[key]) filters[key] = saved.filters[key];
  } catch { /* Keep default display settings when storage is unavailable. */ }
  displayReady = true;
}

export function applySavedPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    if (saved && typeof saved === 'object') {
      for (const key of ['onboardingSeen', 'quickLinkSmartSort', 'searchHistory', 'readerRTL', 'hidePrivateTitles', 'hidePrivateRecent', 'hidePrivateInbox', 'mobileSingleColumn', 'searchAutoLoad', 'translateTags', 'tagDetails', 'tagSuggestions', 'relativeTime', 'autoUpdate', 'gallerySeamlessBrowse', 'immersivePreload', 'immersiveSaveProgress', 'immersiveImageSnap', 'useEx', 'privacyMode', 'useLowFidelityPreview']) {
        if (typeof saved[key] === 'boolean') preferences[key] = saved[key];
      }
      if (searchPageSizes.includes(saved.searchPageSize)) preferences.searchPageSize = saved.searchPageSize;
      if (searchColumnCounts.includes(saved.searchColumns)) preferences.searchColumns = saved.searchColumns;
      if ([6, 24, 168].includes(Number(saved.updateHours))) preferences.updateHours = Number(saved.updateHours);
      if ([10, 20, 40, 60].includes(Number(saved.immersivePreloadCount))) preferences.immersivePreloadCount = Number(saved.immersivePreloadCount);
      if ([0, 5, 10, 20].includes(Number(saved.immersivePreloadBeforeCount))) preferences.immersivePreloadBeforeCount = Number(saved.immersivePreloadBeforeCount);
      preferences.siteMode = ['eh', 'ex', 'fusion'].includes(saved.siteMode)
        ? (saved.useEx === true && saved.siteMode === 'eh' ? 'ex' : saved.siteMode)
        : (saved.useEx === true ? 'ex' : 'eh');
      preferences.useEx = preferences.siteMode === 'ex';
      preferences.loadingStyle = normalizeLoadingStyle(saved.loadingStyle);
    }
  } catch { /* Keep default preferences when storage is unavailable. */ }
  preferencesReady = true;
}

/** 将快捷导航写入服务器或本地存储，并同步全局引用。 */
export async function persistQuickLinks(links) {
  if (serverQuickLinks) {
    const response = await fetch('/api/quick-links', {
      method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(links),
    });
    if (!response.ok) throw new Error((await response.json()).error || '保存设置失败');
  } else localStorage.setItem(quickLinksStorageKey, JSON.stringify(links));
  quickLinks.value = links;
}

/** 恢复默认偏好、视图与本机书库，并清除对应的本地存储项。 */
export async function resetGlobalState() {
  preferencesReady = false;
  Object.assign(preferences, defaultPreferences);
  view.value = defaultSearchDisplay.view;
  Object.assign(filters, defaultSearchDisplay.filters);
  quickLinks.value = [];
  recentReading.value = [];
  clearImmersiveProgress();
  clearImmersiveCache();
  await nextTick();
  try {
    for (const key of [preferencesKey, quickLinksStorageKey, updatesKey, historyKey, 'gallery-lens.search-updates', 'gallery-lens.gallery-page-size', 'gallery-lens.gallery-columns', 'gallery-lens.comments-collapsed', searchDisplayKey]) localStorage.removeItem(key);
  } catch { /* The current page still uses the default settings. */ }
  preferencesReady = true;
}

/** 初始化全站状态监听与异步加载；重复调用不会重复注册监听。 */
export function initializeAppState() {
  if (initialized) return;
  initialized = true;
  themeController.subscribe((theme, palette, ambientStrength) => {
    if (preferences.theme === theme && preferences.palette === palette && preferences.ambientStrength === ambientStrength) return;
    externalThemeSnapshot = JSON.stringify({...preferences, theme, palette, ambientStrength});
    Object.assign(preferences, {theme, palette, ambientStrength});
  });
  watch(() => preferences.theme, value => themeController.setPreference(value), {flush: 'sync'});
  watch(() => preferences.palette, value => themeController.setPalette(value), {flush: 'sync'});
  watch(() => preferences.ambientStrength, value => themeController.setAmbientStrength(value), {flush: 'sync'});
  watch(() => preferences.privacyMode, value => { privacyMode.value = value; }, {flush: 'sync'});
  watch(preferences, value => {
    if (!preferencesReady) return;
    const snapshot = JSON.stringify(value);
    try { if (snapshot !== externalThemeSnapshot) localStorage.setItem(preferencesKey, snapshot); } catch { /* Settings still work for this session. */ }
    externalThemeSnapshot = null;
  }, {deep: true});
  watch([filters, view], () => {
    if (!displayReady) return;
    try { localStorage.setItem(searchDisplayKey, JSON.stringify({view: view.value, filters: {...filters}})); } catch { /* Display settings remain usable for this session. */ }
  }, {deep: true});
  watch(() => preferences.siteMode, mode => { preferences.useEx = mode === 'ex'; }, {flush: 'sync'});
  quickLinksLoaded = readQuickLinks().then(links => {
    quickLinks.value = links;
    return true;
  }).catch(() => false);
  void loadConfig();
  refreshLibrary();
}
