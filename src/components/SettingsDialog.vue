<!--
  [INPUT]: 全站共享状态、浏览器存储、源站配置接口与标签数据库。
  [OUTPUT]: 提供系统配置浮层、分站连接验证、历史与隐私偏好、Cookie 管理、个人配置迁移、导航与链接管理、标签数据库维护及上手教程入口；向宿主页面派发标签数据与搜索重置事件。
  [POS]: 全局通用配置组件，可由首页或 settingsOverlay 独立挂载。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch} from 'vue';
import {version as appVersion} from '../../package.json';
import {buildSearchUrl} from '../lib/search.js';
import {requestSearchPage} from '../lib/searchConnection.js';
import {buildTagSearchIndex} from '../lib/tagSearchIndex.js';
import {plainText} from '../lib/plainText.js';
import {readTagCache, refreshTagTranslations} from '../lib/tagTranslations.js';
import {invalidateGalleryDetails} from '../lib/galleryDetails.js';
import {importPersonalData, mergePersonalData, normalizePersonalData, readPersonalData} from '../lib/personalData.js';
import {normalizeQuickLinks, quickLinksStorageKey, serverQuickLinks} from '../lib/quickLinks.js';
import {clearImmersiveCache, getImmersiveCacheStats, subscribeImmersiveCache} from '../lib/immersiveCache.js';
import {clearImmersiveProgress} from '../lib/immersiveProgress.js';
import {favoritesKey, readGalleryLibrary, recentReadingKey, saveGalleryFavorites} from '../lib/galleryLibrary.js';
import {loadingStyleOptions} from '../lib/loadingStyle.js';
import {sourceOrigin} from '../lib/sourceSite.js';
import {historyKey} from '../lib/searchHistory.js';
import {siteModeLabels, siteModes} from '../lib/fusionSearch.js';
import {inboxKey, subscriptionLimit, subscriptionsHref} from '../lib/subscriptionInbox.js';
import {ambientStrengthRange, themeOptions} from '../lib/theme.js';
import {paletteOptions} from '../lib/palettes.js';
import {defaultPreferences, defaultSearchDisplay, preferencesKey, searchColumnCounts, searchPageSizes, normalizeConfiguration, readConfiguration, writeConfiguration} from '../lib/configuration.js';
import {
  cookieConfigured, favorites, filters, loadConfig, onboardingOpen, persistQuickLinks,
  preferences, quickLinks, quickLinksLoaded, recentReading, resetGlobalState, siteHomeUrl, view,
} from '../lib/appState.js';
import UiIcon from './UiIcon.vue';
import SettingsSelect from './SettingsSelect.vue';
import NtfySettings from './NtfySettings.vue';
import LinkManager from './LinkManager.vue';

const {embedded = false, autoOpen = false, section = ''} = defineProps({
  embedded: Boolean,
  autoOpen: Boolean,
  section: {type: String, default: ''},
});
const emit = defineEmits(['tag-data', 'search-reset', 'close']);

const quickLinkDrafts = ref([]);
const quickLinkError = ref('');
const quickLinkMessage = ref('');
const favoriteDrafts = ref([]);
const favoriteError = ref('');
const favoriteMessage = ref('');
const configurationInput = ref(null);
const configurationBusy = ref(false);
const configurationError = ref('');
const configurationMessage = ref('');
const configurationPreview = shallowRef(null);
const migrationFormat = 'gallery-lens.personal-configuration';
const migrationCategories = {favorites: '我的收藏', subscriptions: '订阅规则'};
const settingsCategory = ref('connection');
const settingsQuery = ref('');
const settingsPanels = ref(null);
const settingsSections = [
  { key: 'connection', label: '站点与连接', scope: '全站', icon: 'lock', description: '切换访问站点，或更新浏览器中的 Cookie。' },
  { key: 'appearance', label: '外观与主题', scope: '所有页面', icon: 'image', description: '明暗外观、氛围强度、配色皮肤与加载动画，以及图片隐私模糊。' },
  { key: 'search', label: '搜索与结果', scope: '搜索页', icon: 'search', description: '结果网格、分页方式，以及标签汉化、标签详情与搜索联想。' },
  { key: 'reading', label: '阅读与预载入', scope: '画廊与阅读窗', icon: 'book', description: '目录无缝浏览、悬浮预览来源、阅读进度保护与图片预载入。' },
  { key: 'links', label: '导航与链接', scope: '首页', icon: 'list', description: '管理首页的快捷导航和我的收藏。每组单独保存。' },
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
  { label: '本地搜索历史', section: 'search', anchor: 'history', keywords: '记录 清空 搜索历史' },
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
  { label: '快捷导航', section: 'links', anchor: 'quick-links', keywords: '快捷 快速 导航 链接 常用 搜索链接 编辑 智能 排序 更新频率' },
  { label: '我的收藏', section: 'links', anchor: 'favorites', keywords: '我的收藏 跟踪 收藏 书签 画廊 保存 管理' },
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
const linkManager = ref(null);
let quickLinkDraftId = 0;
let favoriteDraftId = 0;
const tagTranslations = shallowRef({});
const tagDetails = shallowRef({});
const tagSearchIndex = shallowRef([]);
let tagTextCache = new Map();
let tagIndexVersion = 0;
let disposed = false;
const tagUpdate = reactive({ sha: '', checkedAt: 0, updatedAt: 0, busy: false, message: '', error: '' });
const immersiveCacheStats = ref(getImmersiveCacheStats());
let unsubscribeImmersiveCache;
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
const previewSourceOptions = [{value: false, label: '缩略图'}, {value: true, label: '低保真图'}];
const searchPageSizeOptions = searchPageSizes.map(value => ({value, label: `${value} 条`}));
const searchColumnOptions = searchColumnCounts.map(value => ({value, label: `${value} 个`}));
const paletteGradient = option => `linear-gradient(90deg, ${option.stops.join(', ')})`;
const sampleSearchHref = computed(() => `/?${new URLSearchParams(preferences.siteMode === 'fusion'
  ? {from: 'connection', site: 'fusion'}
  : {url: buildSearchUrl('landscape', defaultSearchDisplay.filters, preferences.useEx), from: 'connection'})}`);
let maintenanceTimer;

function applyTagData(data) {
  if (disposed) return;
  tagUpdate.sha = data.sha || '';
  tagUpdate.checkedAt = data.checkedAt || 0;
  tagUpdate.updatedAt = data.updatedAt || 0;
  if (embedded) return;
  tagTranslations.value = data.translations || {};
  tagDetails.value = data.details || {};
  tagTextCache = new Map();
  const version = ++tagIndexVersion;
  tagSearchIndex.value = [];
  emit('tag-data', {translations: tagTranslations.value, details: tagDetails.value, index: tagSearchIndex.value});
  void buildTagSearchIndex(tagTranslations.value, {plainText, isCurrent: () => !disposed && version === tagIndexVersion}).then(index => {
    if (index && !disposed && version === tagIndexVersion) {
      tagSearchIndex.value = index;
      emit('tag-data', {translations: tagTranslations.value, details: tagDetails.value, index});
    }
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

watch(preferences, value => {
  if (!value.tagDetails) emit('tag-data', {translations: tagTranslations.value, details: tagDetails.value, index: tagSearchIndex.value});
  if (value.autoUpdate) updateTagData();
});

/** 打开系统配置。首页编辑入口可指定导航与链接中的分组。 */
async function show(target = 'connection', linkGroup = '') {
  const known = settingsSections.some(section => section.key === target);
  sectionReminder.value = false;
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

function closeWithDrafts() {
  if (settingsDialog.value.querySelector('.draft-note') && !window.confirm('还有未保存的修改。关闭配置将放弃这些修改，确定关闭吗？')) return;
  cookieDraft.value = '';
  settingsDialog.value.close();
}
function clearHistory() {
  try { localStorage.removeItem(historyKey); historyNotice.value = '搜索历史已清空'; }
  catch { historyNotice.value = '清空失败，请检查本机存储权限'; }
}
const historyNotice = ref('');
const sectionReminder = ref(false);
function selectSettingsSection(key) {
  sectionReminder.value = Boolean(settingsDialog.value?.querySelector('.draft-note'));
  linkManager.value?.stopItemDrag();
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

async function openSettingsSection(sectionName) {
  await show(sectionName === 'ntfy' ? 'notify' : 'connection');
  await nextTick();
  if (settingsPanels.value) settingsPanels.value.scrollTop = 0;
  if (sectionName === 'ntfy') {
    const title = document.getElementById('ntfy-settings-title');
    title?.scrollIntoView({block: 'start'});
    title?.closest('section')?.querySelector('input')?.focus({preventScroll: true});
  }
}

const draftVersion = ref(0);
function onSettingsClose() {
  draftVersion.value++;
  if (!configurationBusy.value) configurationPreview.value = null;
  linkManager.value?.stopItemDrag();
  void nextTick(() => window.dispatchEvent(new Event('gallery-lens:settings-changed')));
  emit('close');
}

function startOnboarding() {
  if (embedded) {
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
  void show('connection').then(() => cookieInput.value?.focus());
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
    key: 'favorites', formId: 'favorite-manager', label: '我的收藏', addLabel: '添加收藏',
    nameKey: 'title', fieldLabel: '标题', addressExample: 'https://e-hentai.org/g/123456/abcdef/',
    note: '支持路径或完整画廊地址。列表顺序决定首页的收藏顺序。',
    empty: '暂无收藏项，可以添加画廊链接，或在搜索结果、画廊详情中收藏。',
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
    closeWithDrafts();
  }
}

function saveFavorites() {
  favoriteError.value = '';
  favoriteMessage.value = '';
  try {
    favorites.value = saveGalleryFavorites(localStorage, favoriteDrafts.value);
    favoriteDrafts.value = favorites.value.map(item => ({ ...item, dragId: ++favoriteDraftId }));
    favoriteMessage.value = favorites.value.length ? `已保存 ${favorites.value.length} 个收藏项` : '收藏已清空';
  } catch (failure) {
    favoriteError.value = failure.message;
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

const checks = ref([]);
const checkedAt = ref('');
watch(() => preferences.siteMode, resetConnectionCheck);
function resetConnectionCheck() {
  checks.value = [];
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
    const report = await Promise.allSettled(targets.map(target => requestSearchPage(target, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })));
    if (controller.signal.aborted) return false;
    checks.value = report.map((row,index) => ({
      site:new URL(targets[index]).hostname, ok:row.status === 'fulfilled',
      message:row.status === 'fulfilled' ? (row.value.hasTable ? '连接正常 · Extended' : '连接正常 · 当前无结果') : row.reason.message,
    }));
    checkedAt.value = new Date().toLocaleTimeString();
    const failure = report.find(row => row.status === 'rejected');
    if (failure) throw failure.reason;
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
    void loadConfig();
    cookieConfigured.value = true;
    cookieDraft.value = '';
    emit('search-reset', {clearRawResponse: false});
    if (await testConnection()) emit('search-reset', {clearRawResponse: false, reload: true});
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
    cookieConfigured.value = Boolean(data.configured);
    cookieDraft.value = '';
    clearImmersiveCache();
    emit('search-reset', {clearRawResponse: true});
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
  await resetGlobalState();
  quickLinkDrafts.value = [];
  quickLinkError.value = '';
  quickLinkMessage.value = '';
  configMessage.value = '已恢复默认配置，并清除浏览器 Cookie 和已保存的浏览进度';
  resettingSettings.value = false;
  return true;
}

onMounted(async () => {
  unsubscribeImmersiveCache = subscribeImmersiveCache(stats => { immersiveCacheStats.value = stats; });
  const cached = await readTagCache();
  if (disposed) return;
  if (cached) applyTagData(cached);
  if (preferences.autoUpdate || !cached) updateTagData();
  maintenanceTimer = window.setInterval(() => {
    if (preferences.autoUpdate) updateTagData();
  }, 60000);
  if (autoOpen) void openSettingsSection(section);
});

onUnmounted(() => {
  disposed = true;
  resetConnectionCheck();
  ++tagIndexVersion;
  unsubscribeImmersiveCache?.();
  window.clearInterval(maintenanceTimer);
  window.clearTimeout(settingsHighlightTimer);
  closeResetConfirmation();
});

defineExpose({show, close: () => settingsDialog.value?.close(), openSettingsSection, startOnboarding, finishOnboarding, configureFromTour});
</script>

<template>
    <dialog ref="settingsDialog" class="settings-dialog" aria-labelledby="settings-title" @cancel.prevent="closeWithDrafts" @click="closeSettingsOnBackdrop" @pointermove="linkManager?.dragItem($event)" @pointerup="linkManager?.stopItemDrag($event)" @pointercancel="linkManager?.stopItemDrag($event)" @close="onSettingsClose">
      <div class="dialog-content"><div class="dialog-heading"><h2 id="settings-title">系统配置 <small class="settings-version">v{{ appVersion }}</small></h2><button type="button" class="close-button" aria-label="关闭配置" @click="closeWithDrafts"><UiIcon name="x" :size="20" /></button></div>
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
                    <button type="button" class="settings-action-button" :disabled="!cookieConfigured || savingCookie || clearingCookie || connectionCheck?.status === 'pending'" @click="testConnection"><UiIcon name="check" :size="15" /> 测试当前站点</button>
                    <a class="settings-action-button" href="/debug"><UiIcon name="terminal" :size="15" /> 调试控制台</a>
                    <button type="button" class="settings-action-button" @click="startOnboarding"><UiIcon name="book" :size="15" /> 上手教程</button>
                  </div>
                  <div v-if="connectionCheck" class="settings-preference-group">
                    <p :class="connectionCheck.status === 'error' ? 'form-error' : 'settings-message'" :role="connectionCheck.status === 'error' ? 'alert' : 'status'">{{ connectionCheck.message }}</p>
                    <template v-if="checks.length">
                      <p v-for="row in checks" :key="row.site" :class="row.ok ? 'settings-message' : 'form-error'">{{ row.site }} · {{ row.message }}</p>
                      <small>检测于 {{ checkedAt }} · 标签数据库{{ tagUpdate.sha ? '已就绪' : '尚未同步' }}</small>
                    </template>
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
            <p class="settings-detail-note">按 Alt / Option + P 可快速切换。图片默认模糊。</p>
            <div class="feature-switch-setting"><label><input type="checkbox" v-model="preferences.hidePrivateTitles"/> 隐私模式下模糊画廊标题</label></div>
            <div class="feature-switch-setting"><label><input type="checkbox" v-model="preferences.hidePrivateRecent"/> 隐私模式下隐藏继续阅读</label></div>
            <div class="feature-switch-setting"><label><input type="checkbox" v-model="preferences.hidePrivateInbox"/> 隐私模式下隐藏订阅封面</label></div>
</div>
              </section>
              <section v-show="settingsCategory === 'search'" class="settings-category" aria-label="搜索与结果设置">
                <div class="settings-preference-group" data-setting="history">
                  <h4>本地搜索历史</h4>
                  <div class="feature-switch-setting"><label><input type="checkbox" v-model="preferences.searchHistory"/> 保存最近 30 条搜索</label>
                    <button type="button" class="settings-action-button" @click="clearHistory">清空历史</button></div>
                  <p class="settings-detail-note">仅保存在本浏览器。隐私模式下暂停记录和展示。{{ historyNotice }}</p>
                </div>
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
                  <div class="feature-switch-setting"><label><input type="checkbox" v-model="preferences.readerRTL"/> 从右向左阅读</label></div>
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
                  <p class="settings-detail-note">备份使用偏好、快捷导航、我的收藏和订阅规则。阅读进度、最近阅读、订阅更新和教程状态留在本机。</p>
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
                <div data-setting="ntfy"><NtfySettings :key="draftVersion" /></div>
                <div class="settings-preference-group">
                  <h4>订阅规则</h4>
                  <p class="settings-detail-note">订阅的画廊地址、检查频率与新增记录都在订阅中心管理，这里只负责推送方式。</p>
                  <a class="settings-action-button" :href="subscriptionsHref()">打开订阅中心<UiIcon name="arrow-right" :size="14" /></a>
                </div>
              </section>
              <LinkManager ref="linkManager" :active="settingsCategory === 'links'" :groups="linkSettings" :dialog="settingsDialog" @jump="revealSetting($event, true)" />
            </div>
          </div>
          <div v-if="sectionReminder" class="settings-detail-note" role="status">切换分组会保留草稿，请在关闭前保存修改。</div>
          <div class="settings-save-note"><UiIcon name="check" :size="15" /><span>偏好设置自动保存；Cookie、快捷导航、我的收藏与通知设置需单独保存。</span></div>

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
</style>
