<!--
  [INPUT]: 复用 ConfirmDialog。使用全站通知。使用全站页眉。读取本机订阅、封面地址、搜索代理和 ntfy 配置。
  [OUTPUT]: 提供首次订阅入口，按查看状态筛选画廊更新，可停止的并行检查、失败重试和持久摘要，并从订阅名称打开搜索结果。
  [POS]: 独立的订阅中心页面。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import ConfirmDialog from './ConfirmDialog.vue';
import {clearMessage, showMessage} from '../lib/pageMessages.js';
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue';
import {addSubscriptions, applySubscriptionScans, inboxKey, monitorPageLimit, readSubscriptionInbox, removeSubscriptionEntries, restoreSubscriptionEntry, scanSubscription, subscriptionsHref, subscriptionsPath, subscriptionUrl, updateSubscriptionInbox} from '../lib/subscriptionInbox.js';
import {publishNtfy, readNtfySettings} from '../lib/ntfyNotifications.js';
import {requestSearchPage} from '../lib/searchConnection.js';
import {galleryCacheScopeKey} from '../lib/galleryDetails.js';
import {localGalleryUrl} from '../lib/parseDetails.js';
import {readQuickLinks} from '../lib/quickLinks.js';
import {displayImageUrl, readExEnabled, sourceUrl} from '../lib/sourceSite.js';
import SiteHeader from './SiteHeader.vue';
import UiIcon from './UiIcon.vue';
import SettingsSelect from './SettingsSelect.vue';
import {openPageSettings} from '../settingsOverlay.js';

const inbox = ref(readSubscriptionInbox(localStorage));
const unread = computed(() => inbox.value.entries.filter(item => !item.read).length);
const activeCount = computed(() => inbox.value.subscriptions.filter(item => !item.paused).length);
const params = new URLSearchParams(location.search);
const selectedSource = ref(params.get('source') || '');
const activeSource = computed(() => inbox.value.subscriptions.find(item => item.url === selectedSource.value));
const sourceEntries = computed(() => activeSource.value
  ? inbox.value.entries.filter(item => item.sources.includes(activeSource.value.url)) : inbox.value.entries);
const sourceUnread = computed(() => sourceEntries.value.filter(item => !item.read).length);
const emptyInbox = computed(() => !inbox.value.subscriptions.length && !inbox.value.entries.length);
const returnKey = 'gallery-lens.inbox-return';
let previousView = history.state;
if (params.get('resume') === '1') {
  try { previousView = JSON.parse(sessionStorage.getItem(returnKey)); } catch { /* 默认显示全部。 */ }
  history.replaceState(previousView, '', subscriptionsHref(selectedSource.value));
}
const unreadOnly = ref(Boolean(previousView?.unreadOnly));
const retained = ref(new Set(previousView?.retained || []));
watch([unreadOnly,selectedSource], () => {
  retained.value.clear();
  history.replaceState({...history.state, unreadOnly:unreadOnly.value,retained:[]},'');
});
const firstSource = computed(() => inbox.value.subscriptions.find(item => item.checkedAt == null));
const checkProgress = ref({done:0,total:0});
let controller;
function stopRefresh() { controller?.abort(); }
const composerOpen = ref(false);
const composerTrigger = ref(null);
const composerPanel = ref(null);
const composerMethod = ref('url');
const subscriptionInput = ref(null);
const failedCovers = ref(new Set());
const visibleEntries = computed(() => sourceEntries.value.filter(item => !unreadOnly.value || !item.read || retained.value.has(item.id)).reverse());
const entryDays = computed(() => {
  const groups = new Map();
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  for (const item of visibleEntries.value) {
    const date = new Date(item.receivedAt);
    const label = date.toDateString() === today.toDateString() ? '今天'
      : date.toDateString() === yesterday.toDateString() ? '昨天' : date.toLocaleDateString('zh-CN');
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  return groups;
});
const latestUnread = computed(() => visibleEntries.value.reduce((latest, item) =>
  !item.read && (!latest || new Date(item.receivedAt) > new Date(latest.receivedAt)) ? item : latest, null));
const urlInput = ref('');
const inputError = ref('');
const confirmation = ref(null);
const refreshing = ref(false);
const scanErrors = ref({...inbox.value.lastScan?.errors});
const notificationError = ref('');
const notificationBusy = ref(false);
const pendingNotifications = ref(0);
const quickLinks = ref([]);
const quickLink = ref('');
const quickLinkError = ref('');
const quickLinksAvailable = computed(() => {
  const existing = new Set(inbox.value.subscriptions.map(item => item.url));
  return quickLinks.value.filter(item => !existing.has(item.url));
});
const subscriptionLabels = computed(() => new Map(inbox.value.subscriptions.map(item => [item.url, item.label])));
const subscriptionSites = computed(() => [...new Set(inbox.value.subscriptions.map(item => subscriptionSite(item.url)))]);
const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'short'});

function subscriptionSite(url) { return new URL(url).hostname; }

watch(() => activeSource.value?.url, source => {
  history.replaceState(history.state, '', subscriptionsHref(source));
});

async function openComposer(method = 'url') {
  composerOpen.value = true;
  composerMethod.value = method;
  await nextTick();
  const target = method === 'quick' || subscriptionInput.value?.disabled ? composerPanel.value : subscriptionInput.value;
  target?.focus();
}

async function closeComposer() {
  composerOpen.value = false;
  await nextTick();
  composerTrigger.value?.focus();
}

function galleryHref(item) {
  return `${localGalleryUrl(item.url)}&${returnContext()}`;
}

function searchHref(subscription) {
  return `/?url=${encodeURIComponent(subscription.url)}&${returnContext()}`;
}

function returnContext() {
  const context = new URLSearchParams({from: 'subscriptions'});
  if (activeSource.value) context.set('subscriptionSource', activeSource.value.url);
  return context;
}

function rememberScroll(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (unreadOnly.value) {
    for (const item of visibleEntries.value) retained.value.add(item.id);
    const view = {unreadOnly:true, retained:[...retained.value]};
    history.replaceState({...history.state,...view},'');
    try { sessionStorage.setItem(returnKey,JSON.stringify(view)); } catch { /* 浏览器返回仍可恢复。 */ }
  }
  const target = new URL(event.currentTarget.href);
  if (unreadOnly.value) target.searchParams.set('subscriptionUnread','1');
  else target.searchParams.delete('subscriptionUnread');
  target.searchParams.set('subscriptionScroll', String(Math.round(window.scrollY)));
  event.currentTarget.href = target.href;
}

function onStorage(event) {
  if (!event || event.key === inboxKey || event.key === null) inbox.value = readSubscriptionInbox(localStorage);
}

async function updateInbox(update) {
  inbox.value = await updateSubscriptionInbox(update);
}

async function importQuickLink() {
  const link = quickLinksAvailable.value.find(item => item.url === quickLink.value);
  if (!link) return;
  quickLinkError.value = '';
  try {
    await updateInbox(current => addSubscriptions(current, [link]));
    quickLink.value = '';
    showMessage('import', `已导入「${link.label}」`);
  } catch (failure) { showMessage('import', failure.message, 'error'); }
}

async function addLinks() {
  inputError.value = '';
  const urls = urlInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!urls.length) { inputError.value = '请输入至少一个结果页链接'; return; }
  try {
    await updateInbox(current => addSubscriptions(current, urls));
    urlInput.value = '';
  } catch (failure) { inputError.value = failure.message; }
}

async function changeSubscription(subscription, remove = false) {
  try {
    await updateInbox(current => ({...current, subscriptions: remove
      ? current.subscriptions.filter(item => item.url !== subscription.url)
      : current.subscriptions.map(item => item.url === subscription.url ? {...item, paused: !item.paused} : item)}));
    if (remove) delete scanErrors.value[subscription.url];
    if (remove && selectedSource.value === subscription.url) selectedSource.value = '';
  } catch { showMessage('action', '无法保存订阅变更，请检查浏览器存储', 'error'); }
}

async function markViewed(id) {
  try {
    const source = activeSource.value?.url;
    await updateInbox(current => ({...current, entries: current.entries.map(item =>
      (id === null ? !source || item.sources.includes(source) : item.id === id) ? {...item, read: true} : item)}));
  } catch { showMessage('action', '无法保存画廊查看状态，请检查浏览器存储', 'error'); }
}

function clearUpdates() {
  return confirmation.value.ask({
    title: '清空全部画廊更新？', label: '确认清空',
    description: '删除已获取的全部更新。此操作无法撤销，订阅仍会继续检查新的画廊。',
    onConfirm: () => removeEntries(),
  });
}

async function removeEntries(id = null) {
  let removed;
  let index;
  try {
    await updateInbox(current => {
      if (id !== null) {
        index = current.entries.findIndex(item => item.id === id);
        removed = current.entries[index];
      }
      return removeSubscriptionEntries(current, id);
    });
    if (id === null) {
      clearMessage('undo');
      showMessage('action', '已清空画廊更新');
    } else if (removed) {
      showMessage('undo', '已删除画廊更新', 'success', 5000, {label: '撤销', run: async () => {
        try {
          await updateInbox(current => restoreSubscriptionEntry(current, removed, index));
          showMessage('action', '已恢复画廊更新');
        } catch { showMessage('action', '无法恢复画廊更新，请检查浏览器存储', 'error'); }
      }});
    }
  } catch {
    showMessage('action', '无法删除画廊更新，请检查浏览器存储', 'error');
  }
}

async function refreshAll(url = '') {
  if (refreshing.value || notificationBusy.value) return;
  const retry = url === 'failed';
  const subscriptions = readSubscriptionInbox(localStorage).subscriptions.filter(item => !item.paused && (retry ? scanErrors.value[item.url] : !url || item.url === url));
  if (!subscriptions.length) return;
  refreshing.value = true;
  controller = new AbortController();
  retained.value.clear();
  history.replaceState({...history.state,retained:[]},'');
  for (const item of subscriptions) delete scanErrors.value[item.url];
  const scans = new Map();
  const scope = localStorage.getItem(galleryCacheScopeKey);
  let next = 0;
  let completed = 0;
  const sameSession = () => scope === localStorage.getItem(galleryCacheScopeKey);
  const progress = () => { checkProgress.value = {done:completed, total:subscriptions.length}; };
  const scanNext = async () => {
    while (!controller.signal.aborted && next < subscriptions.length && sameSession()) {
      const subscription = subscriptions[next++];
      try {
        const scan = await scanSubscription(subscription.url, target => {
          if (!sameSession()) throw new Error('源站会话已变更，请重新刷新');
          return requestSearchPage(target, {signal: AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
        });
        scans.set(subscription.url, scan);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (sameSession()) scanErrors.value[subscription.url] = failure.message;
      }
      completed++;
      if (completed < subscriptions.length && sameSession()) progress();
    }
  };
  try {
    progress();
    await Promise.all([scanNext(), scanNext()]);
    if (!sameSession()) throw new Error('源站会话已变更，请重新刷新');
    let added = 0;
    if (completed || controller.signal.aborted) {
      await updateInbox(current => {
        if (!sameSession()) throw new Error('源站会话已变更，请重新刷新');
        const merged = applySubscriptionScans(current, scans, Date.now());
        added = merged.added;
        return {...merged.inbox, lastScan:{at:Date.now(), success:scans.size, failed:completed - scans.size, added, stopped:controller.signal.aborted, errors:{...scanErrors.value}}};
      });
      failedCovers.value.clear();
    }

    if (added && readNtfySettings(localStorage).enabled) {
      pendingNotifications.value += added;
      await sendNotification();
    }
  } catch (failure) {
    showMessage('refresh', failure.message || '无法完成刷新', 'error');
  } finally { refreshing.value = false; }
}

async function sendNotification() {
  if (notificationBusy.value) return;
  notificationError.value = '';
  notificationBusy.value = true;
  const count = pendingNotifications.value;
  try {
    const settings = readNtfySettings(localStorage);
    if (!settings.enabled) throw new Error('请在系统配置中启用 ntfy 摘要后重试');
    await publishNtfy(settings, {count, click: new URL(subscriptionsPath, location.origin).href});
    pendingNotifications.value -= count;
    showMessage('notification', '新增摘要已发送');
  } catch (failure) {
    notificationError.value = failure.message;
    showMessage('notification', failure.message, 'error');
  }
  finally { notificationBusy.value = false; }
}

const restoreInbox = () => onStorage();
async function loadQuickLinks() {
  try {
    const links = await readQuickLinks();
    const unique = new Map();
    for (const {url, label} of links) {
      const target = subscriptionUrl(sourceUrl(url, readExEnabled()));
      if (target && !unique.has(target)) unique.set(target, {url: target, label});
    }
    quickLinks.value = [...unique.values()];
    if (!quickLinksAvailable.value.some(item => item.url === quickLink.value)) quickLink.value = '';
  } catch { quickLinkError.value = '无法读取快捷导航，请刷新页面后重试'; }
}
onMounted(() => {
  document.title = '订阅中心 · Gallery Lens';
  const legacyFilters = ['view', 'date', 'tag'].filter(key => params.has(key));
  if (legacyFilters.length) {
    const url = new URL(location.href);
    for (const key of legacyFilters) url.searchParams.delete(key);
    history.replaceState(history.state, '', url);
  }
  const scroll = Number(params.get('scroll'));
  if (Number.isSafeInteger(scroll) && scroll > 0) {
    void nextTick(() => requestAnimationFrame(() => window.scrollTo({top: scroll, behavior: 'instant'})));
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', restoreInbox);
  window.addEventListener('gallery-lens:settings-changed', loadQuickLinks);
  void loadQuickLinks();
});
onUnmounted(() => {
  stopRefresh();
  window.removeEventListener('storage', onStorage);
  window.removeEventListener('pageshow', restoreInbox);
  window.removeEventListener('gallery-lens:settings-changed', loadQuickLinks);
});
</script>

<template>
  <ConfirmDialog ref="confirmation" />
  <div class="app-shell">
    <SiteHeader inbox-active :unread-count="unread" @settings="openPageSettings()" />
    <main class="subscription-inbox">
      <div class="inbox-intro">
        <h1>订阅中心</h1>
        <div class="inbox-intro-actions">
          <button v-if="inbox.subscriptions.length" type="button" class="settings-action-button" :disabled="refreshing || notificationBusy || !activeCount" :aria-busy="refreshing" @click="refreshAll()">
            <UiIcon name="refresh" :size="16" />{{ refreshing ? '正在刷新…' : '刷新订阅' }}
          </button>
          <button v-if="!emptyInbox" ref="composerTrigger" type="button" class="primary-button" :aria-expanded="composerOpen" aria-controls="inbox-composer" @click="openComposer()">
            <UiIcon name="plus" :size="16" /> 新建订阅
          </button>
        </div>
      </div>

      <div v-if="refreshing || inbox.lastScan" class="scan-summary" role="status">
        <template v-if="refreshing">
          正在检查订阅 {{ checkProgress.done }} / {{ checkProgress.total }}
          <progress aria-label="订阅检查进度" :value="checkProgress.done" :max="checkProgress.total || 1" />
          <button type="button" class="inbox-text-button" @click="stopRefresh">停止检查</button>
        </template>
        <template v-else>
          <time>{{ inbox.lastScan.stopped ? '已停止' : '上次检查' }} · {{ dateFormat.format(inbox.lastScan.at) }}</time>
          <span :class="inbox.lastScan.failed && !inbox.lastScan.success ? 'scan-failed' : inbox.lastScan.failed || inbox.lastScan.stopped ? 'scan-warning' : 'scan-success'">{{ inbox.lastScan.success }} 条检查成功，{{ inbox.lastScan.failed }} 条失败，新增 {{ inbox.lastScan.added }} 个画廊</span>
          <button v-if="inbox.subscriptions.some(s => !s.paused && scanErrors[s.url])" type="button" class="inbox-text-button" @click="refreshAll('failed')">仅重试失败项</button>
        </template>
      </div>
      <p v-if="firstSource" class="scan-summary">首次刷新只记录已有结果，之后才收录新增画廊。<a :href="searchHref(firstSource)" @click="rememberScroll">查看已有画廊</a></p>
      <div class="inbox-layout">
        <section v-if="emptyInbox && !composerOpen" class="first-subscription">
          <UiIcon name="bookmark" :size="30"/>
          <h2>还没有订阅内容</h2>
          <p>订阅标签、上传者或搜索条件。首次刷新记录已有结果，之后只收录新增画廊。</p>
          <button ref="composerTrigger" type="button" class="primary-button" @click="openComposer()"><UiIcon name="plus" :size="16"/>新建订阅</button>
          <button type="button" class="inbox-text-button" @click="openComposer('quick')">从快捷导航导入</button>
        </section>
        <section v-show="composerOpen" id="inbox-composer" ref="composerPanel" class="inbox-composer" tabindex="-1" aria-labelledby="inbox-composer-title">
          <div class="inbox-composer-heading">
            <h2 id="inbox-composer-title">{{ inbox.subscriptions.length ? '添加订阅' : '添加第一条订阅' }}</h2>
            <button type="button" class="inbox-text-button" aria-label="收起订阅表单" @click="closeComposer"><UiIcon name="x" :size="16" /></button>
          </div>
          <div class="inbox-methods" role="group" aria-label="添加方式">
            <button type="button" :aria-pressed="composerMethod === 'url'" @click="composerMethod = 'url'"><UiIcon name="external" :size="15" /> 粘贴链接</button>
            <button type="button" :aria-pressed="composerMethod === 'quick'" @click="composerMethod = 'quick'"><UiIcon name="bookmark" :size="15" /> 快速导入</button>
          </div>
          <form v-show="composerMethod === 'url'" class="inbox-import" @submit.prevent="addLinks">
            <label for="subscription-urls">画廊查询或搜索结果链接</label>
            <textarea id="subscription-urls" ref="subscriptionInput" v-model="urlInput" rows="3" :disabled="refreshing" placeholder="粘贴 E-Hentai 或 ExHentai 的结果页链接" :aria-describedby="inputError ? 'subscription-urls-hint subscription-urls-error' : 'subscription-urls-hint'" :aria-invalid="Boolean(inputError)" />
            <p v-if="inputError" id="subscription-urls-error" class="form-error" role="alert">{{ inputError }}</p>
            <div class="inbox-composer-submit">
              <p id="subscription-urls-hint">支持搜索、标签和上传者结果页，每行一个。</p>
              <button type="submit" class="primary-button" :disabled="refreshing">添加订阅 <UiIcon name="arrow-right" :size="15" /></button>
            </div>
          </form>
          <form v-if="composerOpen && composerMethod === 'quick'" class="inbox-import" @submit.prevent="importQuickLink">
            <label id="inbox-quick-link-label" for="inbox-quick-link">从快捷导航导入</label>
            <div class="inbox-quick-actions">
              <SettingsSelect id="inbox-quick-link" v-model="quickLink" :disabled="refreshing" :options="quickLinksAvailable.map(item => ({value: item.url, label: item.label}))"
                :placeholder="quickLinksAvailable.length ? '选择已保存的查询' : '暂无可导入的查询'" />
              <button class="primary-button" type="submit" :disabled="refreshing || !quickLink">导入 <UiIcon name="arrow-right" :size="15" /></button>
            </div>
            <p v-if="quickLinkError" class="form-error" role="alert">{{ quickLinkError }}</p>
          </form>
        </section>

        <section v-if="!emptyInbox" class="inbox-feed" aria-labelledby="inbox-feed-title">
          <div class="inbox-feed-heading">
            <h2 id="inbox-feed-title">画廊更新</h2>
            <div v-if="inbox.entries.length" class="inbox-feed-actions">
              <a v-if="latestUnread" class="inbox-latest inbox-text-button" :href="galleryHref(latestUnread)" @click="rememberScroll">
                查看最新画廊 <UiIcon name="arrow-right" :size="15" />
              </a>
              <button v-if="sourceUnread" class="inbox-text-button" type="button" @click="markViewed(null)">{{ activeSource ? '此来源标为已查看' : '全部标为已查看' }}</button>
              <button type="button" class="inbox-text-button" @click="clearUpdates">清空全部</button>
            </div>
          </div>
          <div v-if="inbox.entries.length" class="inbox-filters" role="group" aria-label="画廊筛选">
            <button type="button" :aria-pressed="!unreadOnly" @click="unreadOnly = false">全部 {{ sourceEntries.length }}</button>
            <button type="button" :aria-pressed="unreadOnly" @click="unreadOnly = true">未查看 {{ sourceUnread }}</button>
            <a href="#inbox-management-title">管理订阅 {{ inbox.subscriptions.length }}</a>
          </div>
          <div v-if="activeSource" class="inbox-feed-actions inbox-source-context">
            <span>来源 · {{ activeSource.label }}</span>
            <button class="inbox-text-button" type="button" @click="selectedSource = ''">查看全部来源</button>
          </div>
          <div v-if="visibleEntries.length">
            <section v-for="[day, entries] in entryDays" :key="day" class="entry-day">
            <h3>{{ day }}</h3>
            <ul class="inbox-entries">
            <li v-for="item in entries" :key="item.id" :class="{'inbox-unread': !item.read}">
              <a class="inbox-entry-cover item-image" :href="galleryHref(item)" tabindex="-1" aria-hidden="true" @click="rememberScroll">
                <img v-if="item.image && !failedCovers.has(item.image)" :src="displayImageUrl(item.image)" alt="" loading="lazy" decoding="async" @error="failedCovers.add(item.image)" />
                <span v-else class="missing-image"><UiIcon name="image" :size="21" /> 无封面</span>
              </a>
              <div class="inbox-entry-text">
                <h3 class="item-title"><a class="inbox-entry-title" :href="galleryHref(item)" @click="rememberScroll">{{ item.title }}</a><span v-if="!item.read" class="sr-only">未查看</span></h3>
                <div class="inbox-entry-meta">
                  <span v-if="item.category && item.category !== '未分类'" class="category" :data-category="item.category">{{ item.category }}</span>
                  <time :datetime="new Date(item.receivedAt).toISOString()"><UiIcon name="calendar" :size="14" /> {{ dateFormat.format(item.receivedAt) }}</time>
                  <span v-if="item.pages"><UiIcon name="book" :size="14" /> {{ item.pages }}</span>
                </div>
                <small v-if="item.sources.some(url => subscriptionLabels.has(url))">来源：<button v-for="url in item.sources.filter(key => subscriptionLabels.has(key))" :key="url" type="button" class="source-tag" @click="selectedSource = url">{{ subscriptionLabels.get(url) }}</button></small>
              </div>
              <div class="inbox-entry-actions">
                <button v-if="!item.read" type="button" class="inbox-text-button" @click="markViewed(item.id)"><UiIcon name="check" :size="15" />标为已查看</button>
                <button type="button" class="inbox-text-button" aria-label="删除画廊更新" data-tip="删除画廊更新" @click="removeEntries(item.id)"><UiIcon name="trash" :size="16" /></button>
              </div>
            </li>
            </ul>
            </section>
          </div>
          <div v-else-if="!composerOpen" class="inbox-empty ui-state" role="status">
            <UiIcon name="image" :size="16" />
            <div>
              <p>{{ unreadOnly ? '没有未查看的画廊' : '暂无新增画廊' }}</p>
              <p v-if="!inbox.subscriptions.length">新建一条订阅，开始跟踪画廊更新</p>
            </div>
          </div>
        </section>

        <section v-if="!emptyInbox" class="inbox-management" aria-labelledby="inbox-management-title">
          <div class="inbox-management-heading">
            <div class="inbox-management-title">
              <h2 id="inbox-management-title">管理订阅</h2>
              <span v-if="inbox.subscriptions.length" class="inbox-active-count">{{ activeCount }} 条启用</span>
              <span v-if="subscriptionSites.length === 1" class="inbox-management-site">检索站点：{{ subscriptionSites[0] }}</span>
            </div>
            <button v-if="pendingNotifications && notificationError" type="button" class="inbox-text-button" :disabled="refreshing || notificationBusy" @click="sendNotification">重试发送摘要</button>
          </div>
          <div v-if="inbox.subscriptions.length" class="inbox-list-heading inbox-source-grid" aria-hidden="true">
            <span>订阅名称</span><span>最近更新</span><span>最近检查</span><span>操作</span>
          </div>
          <ul v-if="inbox.subscriptions.length" class="subscription-list" role="list">
            <li v-for="(subscription, index) in inbox.subscriptions" :key="subscription.url" class="inbox-source-grid" :class="{'is-selected': activeSource?.url === subscription.url}">
              <div class="inbox-source-name">
                <a :href="searchHref(subscription)" class="inbox-source-title" data-tip="打开此订阅的画廊搜索" @click="rememberScroll">{{ subscription.label }}</a>
                <small v-if="subscriptionSites.length > 1" class="inbox-source-site">{{ subscriptionSite(subscription.url) }}</small>
                <small v-if="subscription.paused" class="inbox-source-badge">已暂停</small>
              </div>
              <div class="inbox-source-meta inbox-source-published" role="group" aria-label="最近更新">
                <span class="inbox-mobile-label" aria-hidden="true">更新</span>
                <time v-if="subscription.latestPublished" :datetime="subscription.latestPublished.replace(' ', 'T')">{{ subscription.latestPublished }}</time>
                <span v-else aria-label="暂无发布时间">—</span>
              </div>
              <div class="inbox-source-meta inbox-source-checked" role="group" aria-label="最近检查">
                <span class="inbox-mobile-label" aria-hidden="true">检查</span>
                <time v-if="subscription.checkedAt !== null" :datetime="new Date(subscription.checkedAt).toISOString()">{{ dateFormat.format(subscription.checkedAt) }}</time>
                <span v-else>尚未刷新</span>
                <small v-if="subscription.limited" class="inbox-source-badge" :title="`上次检查覆盖前 ${monitorPageLimit} 页`">前 {{ monitorPageLimit }} 页</small>
              </div>
              <div class="inbox-source-actions">
                <button type="button" class="inbox-text-button" :aria-label="scanErrors[subscription.url] ? '重试此订阅' : '刷新此订阅'" :data-tip="scanErrors[subscription.url] ? '重试此订阅' : '刷新此订阅'" :disabled="refreshing || notificationBusy || subscription.paused" @click="refreshAll(subscription.url)"><UiIcon :name="scanErrors[subscription.url] ? 'reset' : 'refresh'" :size="16" /></button>
                <button class="inbox-text-button" type="button" :aria-label="subscription.paused ? '恢复订阅' : '暂停订阅'" :data-tip="subscription.paused ? '恢复订阅' : '暂停订阅'" :disabled="refreshing" @click="changeSubscription(subscription)"><UiIcon :name="subscription.paused ? 'play' : 'pause'" :size="16" /></button>
                <button class="inbox-text-button" type="button" aria-label="取消订阅" data-tip="取消订阅" :popovertarget="`inbox-remove-${index}`" :disabled="refreshing"><UiIcon name="remove" :size="16" /></button>
                <div :id="`inbox-remove-${index}`" popover class="inbox-remove-confirmation" role="dialog" aria-label="取消订阅确认">
                  <p>取消订阅「{{ subscription.label }}」？</p>
                  <div>
                    <button class="inbox-text-button" type="button" :popovertarget="`inbox-remove-${index}`" popovertargetaction="hide" autofocus>保留订阅</button>
                    <button class="inbox-text-button inbox-danger" type="button" :disabled="refreshing" @click="changeSubscription(subscription, true)">确认取消</button>
                  </div>
                </div>
              </div>
              <p v-if="scanErrors[subscription.url]" class="form-error" role="alert">{{ scanErrors[subscription.url] }}</p>
            </li>
          </ul>
          <div v-else class="inbox-no-sources ui-state" role="status"><UiIcon name="list" :size="16" /> 暂无订阅</div>
          <p v-if="!inbox.subscriptions.length && !emptyInbox" class="inbox-baseline">
            <UiIcon name="info-circle" :size="16" />
            <span>首次刷新会记录已有结果，之后只收录新增画廊</span>
          </p>
        </section>
      </div>
    </main>
    <footer class="site-footer">
      <a href="https://github.com/01Petard/E-Hentai-Fetcher" target="_blank" rel="noopener noreferrer">
        Gallery Lens <span class="footer-dot">·</span> E-Hentai 图库搜索与浏览
      </a>
    </footer>
  </div>
</template>

<style scoped>
.scan-summary { display:flex; flex-wrap:wrap; align-items:center; gap:8px 14px; padding:10px 0; font-size:var(--fs-caption); color:var(--text-secondary); }
.scan-success { color: var(--semantic-success-text); }
.scan-warning { color: var(--semantic-warning-text); }
.scan-failed { color: var(--text-danger); }
.scan-summary progress { accent-color:var(--interaction); }
.source-tag { padding:3px 6px; color:var(--interaction); background:var(--paper-1); border:0; border-radius:6px; margin:2px; font:inherit; cursor:pointer; }

.app-shell > .subscription-inbox {
  --inbox-radius: 0;
  padding-block: var(--space-3) var(--space-6);
}

.inbox-intro {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-5);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border);
}
.inbox-intro h1 { margin: 0; font-size: var(--fs-page); }
.inbox-intro-actions, .inbox-entry-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2) var(--space-3); }
.inbox-intro-actions svg { width: 16px; height: 16px; flex: none; }

.inbox-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-5);
  margin-top: var(--space-4);
}
.inbox-feed-heading, .inbox-management-heading, .inbox-composer-heading, .inbox-composer-submit {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}
.inbox-feed-heading h2, .inbox-management-heading h2, .inbox-composer h2 { margin: 0; color: var(--text-primary); }
.inbox-feed-heading h2, .inbox-management-heading h2 { font-size: var(--fs-section); }
.inbox-latest { text-decoration: none; }
.inbox-feed-heading {
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--border);
}
.inbox-text-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--fs-body);
  cursor: pointer;
}
.inbox-text-button { padding: var(--space-1) var(--space-2); min-height: 32px; border-radius: var(--radius-2); white-space: nowrap; }
.inbox-text-button:hover:not(:disabled) { color: var(--text-primary); background: var(--surface-hover); }
.inbox-text-button[aria-pressed='true'] { color: var(--text-accent); background: var(--surface-selected); }
.inbox-text-button:disabled { opacity: .5; cursor: default; }
.inbox-feed-actions { margin-inline-start: auto; display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.inbox-source-context { margin: var(--space-1) 0 0; color: var(--text-secondary); font-size: var(--fs-caption); overflow-wrap: anywhere; }
.inbox-clear-dialog { width: min(410px, calc(100% - 32px)); padding: var(--space-5); }
.inbox-clear-dialog h2 { margin: 0; font-size: var(--fs-body); font-weight: var(--weight-semibold); }
.inbox-clear-dialog p { margin: var(--space-3) 0 var(--space-5); }
.inbox-danger { color: var(--text-danger); }

.inbox-composer {
  margin: 0;
  padding: clamp(var(--space-4), 3vw, var(--space-5));
  border: 1px solid var(--border);
  border-radius: var(--inbox-radius);
  background: var(--surface);
}
.inbox-composer h2 { font-size: var(--fs-section); }
.inbox-composer-heading .inbox-text-button { width: 34px; }
.inbox-methods {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-4);
  padding: var(--space-1);
  border-radius: var(--radius-3);
  background: var(--page-bg);
}
.inbox-methods button {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 40px;
  height: 40px;
  padding: 0 var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-2);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--fs-body);
  cursor: pointer;
}
.inbox-methods button:hover { color: var(--text-primary); }
.inbox-methods button[aria-pressed='true'] {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text-primary);
  box-shadow: none;
  font-weight: var(--weight-semibold);
}
.inbox-import { display: grid; gap: var(--space-2); margin-top: var(--space-4); }
.inbox-import label { font-size: var(--fs-body); font-weight: var(--weight-semibold); }
.inbox-import p { margin: 0; font-size: var(--fs-caption); }
.inbox-composer-submit { justify-content: space-between; flex-wrap: wrap; margin-top: var(--space-1); }
.inbox-composer-submit p { color: var(--text-secondary); }
.inbox-composer-submit .primary-button { min-height: 40px; height: 40px; padding: 0 var(--space-4); }
.inbox-import textarea {
  width: 100%;
  min-height: 90px;
  padding: var(--space-3) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-3);
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--fs-body);
  line-height: var(--lh-reading);
  resize: vertical;
}
.inbox-import textarea[aria-invalid='true'] { border-color: var(--text-danger); }
.inbox-quick-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2); }
.inbox-quick-actions .primary-button { padding: var(--space-2) var(--space-3); }
.inbox-import :deep(.settings-select) { width: 100%; font-size: var(--fs-body); }
.inbox-import :deep(.settings-select-trigger) { min-height: 44px; padding: var(--space-2) var(--space-3); background: var(--page-bg); font-weight: var(--weight-medium); }
.inbox-import :deep(.settings-select-trigger span) { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.inbox-import :deep(.settings-select-trigger:disabled) { cursor: default; opacity: .65; }
.inbox-import :deep(.settings-select-options) { max-height: min(240px, 35dvh); overflow: auto; overscroll-behavior: contain; }
.inbox-import :deep(.settings-select-option span) { overflow-wrap: anywhere; }

.inbox-entries, .subscription-list { list-style: none; padding: 0; margin: 0; }
.inbox-entries li {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3);
  border-bottom: 1px solid var(--border);
  background: var(--paper-0);
}
.inbox-entry-cover { width: 100%; height: 116px; border: 1px solid var(--border); }
.inbox-entry-cover .missing-image { display: grid; justify-items: center; gap: var(--space-1); }
.inbox-entry-text { display: grid; gap: var(--space-2); overflow-wrap: anywhere; }
.inbox-entry-text .item-title { margin: 0; }
.inbox-entry-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.inbox-entry-meta > :is(time, span) { display: inline-flex; align-items: center; gap: var(--space-1); }
.inbox-entry-meta, .inbox-entry-text small { color: var(--text-secondary); font-size: var(--fs-caption); }
.inbox-entry-title, .subscription-list .inbox-source-title { color: var(--text-primary); font-weight: var(--weight-semibold); text-decoration: none; }
.inbox-entry-title { font-weight: var(--weight-regular); }
.inbox-unread .inbox-entry-title { font-weight: var(--weight-bold); }
.inbox-entry-title:hover, .subscription-list .inbox-source-title:hover { color: var(--text-accent); text-decoration: underline; text-underline-offset: 3px; }
.inbox-entry-actions { justify-content: end; gap: var(--space-1) var(--space-1); }
.inbox-entry-actions button { font-size: var(--fs-caption); text-decoration: none; }

.inbox-empty {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding-block: var(--space-3) var(--space-1);
  color: var(--text-secondary);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}
.inbox-empty svg { flex: none; margin-top: 2px; }
.inbox-empty p { margin: 0; }
.inbox-empty p + p { margin-top: var(--space-1); font-size: var(--fs-caption); }

.inbox-management { min-width: 0; }
.inbox-management-heading { flex-wrap: wrap; padding: 0 0 var(--space-3); }
.inbox-management-title,
.inbox-source-name, .inbox-source-meta { display: flex; align-items: center; gap: var(--space-2); }
.inbox-management-title, .inbox-source-name, .inbox-source-meta { flex-wrap: wrap; }
.inbox-management-title { gap: var(--space-2) var(--space-3); }
.inbox-active-count, .inbox-management-site, .inbox-source-site, .inbox-source-meta, .inbox-source-badge, .inbox-list-heading {
  color: var(--text-secondary);
  font-size: var(--fs-caption);
  font-variant-numeric: tabular-nums;
}
.inbox-active-count, .inbox-source-badge { padding: 2px var(--space-2); background: var(--surface-soft); border-radius: var(--radius-2); white-space: nowrap; }
.inbox-source-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(132px, 18%) minmax(185px, 21%) 120px;
  align-items: center;
  gap: 0 var(--space-4);
  padding-inline: var(--space-3);
}
.inbox-list-heading { min-height: 34px; padding-inline-end: var(--space-4); background: var(--surface-soft); border-block: 1px solid var(--border); }
.inbox-list-heading span:last-child { text-align: end; }
.subscription-list li { min-height: 46px; border-bottom: 1px solid var(--border); }
.subscription-list li.is-selected { background: var(--surface-selected); }
.subscription-list .inbox-source-title {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: var(--space-1) 0;
  border: 0;
  background: transparent;
  font-size: var(--fs-body);
  text-align: start;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.inbox-source-actions { display: flex; justify-content: end; }
.inbox-mobile-label { display: none; }
.inbox-source-actions > .inbox-text-button { width: 40px; min-height: 40px; padding: 0; }
.subscription-list .form-error { grid-column: 1 / -1; margin: 0 0 var(--space-2); overflow-wrap: anywhere; }
.inbox-remove-confirmation {
  width: min(264px, calc(100vw - 24px));
  padding: var(--space-3);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-primary);
  box-shadow: var(--elevation-2);
  font-size: var(--fs-body);
  overflow-wrap: anywhere;
}
@supports (position-area: bottom span-left) {
  .inbox-remove-confirmation {
    inset: auto;
    position-area: bottom span-left;
    position-try-fallbacks: flip-block;
    margin: var(--space-1) 0;
    justify-self: end;
  }
}
.inbox-remove-confirmation p { margin: 0 0 var(--space-2); }
.inbox-remove-confirmation > div { display: flex; justify-content: end; gap: var(--space-2); }
.inbox-remove-confirmation .inbox-danger { color: var(--text-danger); }
.inbox-no-sources { display: flex; gap: var(--space-2); align-items: center; padding: var(--space-4) 0; border-bottom: 1px solid var(--border); color: var(--text-secondary); font-size: var(--fs-body); }
.inbox-baseline { display: flex; align-items: start; gap: var(--space-2); margin: var(--space-4) 0 0; color: var(--text-secondary); font-size: var(--fs-caption); line-height: var(--lh-reading); }
.inbox-baseline svg { flex: none; margin-top: 2px; }

.subscription-inbox :is(a, button, textarea, select, h2):focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
@media (max-width: 760px) {
  .inbox-list-heading { display: none; }
  .subscription-list { border-top: 1px solid var(--border); }
  .inbox-source-grid { grid-template-columns: minmax(0, 1fr) 120px; padding-inline: var(--space-2); gap: 0 var(--space-2); }
  .inbox-source-name { grid-column: 1 / -1; }
  .inbox-source-published, .inbox-source-checked { grid-column: 1; }
  .inbox-source-actions { grid-area: 2 / 2 / span 2; }
  .inbox-mobile-label { display: inline; color: var(--text-muted); }
  .subscription-list li { padding-block: var(--space-1); }
  .inbox-entries li { grid-template-columns: 72px minmax(0, 1fr); gap: var(--space-2) var(--space-3); }
  .inbox-entry-cover { grid-row: span 2; align-self: start; height: 92px; }
  .inbox-entry-actions { grid-column: 2; justify-content: start; }
}
@media (max-width: 560px) {
  .inbox-intro-actions { gap: var(--space-1) var(--space-2); }
  .inbox-intro-actions > button { padding-inline: var(--space-2); font-size: var(--fs-caption); }
  .inbox-feed-actions { margin-inline-start: 0; }
  .inbox-intro-actions :is(.primary-button, .settings-action-button), .inbox-methods button { min-height: 44px; height: 44px; }
  .inbox-entry-actions { margin-inline-start: -6px; }
  .inbox-entry-actions button { min-height: 40px; }
}
</style>
