<!--
  [INPUT]: 读取本机订阅、搜索代理和 ntfy 配置。
  [OUTPUT]: 展示并筛选画廊更新，恢复详情返回位置，提供订阅刷新和更新清理。
  [POS]: 独立的订阅中心页面。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue';
import {addSubscriptions, applySubscriptionScans, inboxKey, monitorPageLimit, readSubscriptionInbox, removeSubscriptionEntries, restoreSubscriptionEntry, scanSubscription, subscriptionsHref, subscriptionsPath, subscriptionUrl, subscriptionView, updateSubscriptionInbox} from '../lib/subscriptionInbox.js';
import {publishNtfy, readNtfySettings} from '../lib/ntfyNotifications.js';
import {requestSearchPage} from '../lib/searchConnection.js';
import {galleryCacheScopeKey} from '../lib/galleryDetails.js';
import {localGalleryUrl} from '../lib/parseDetails.js';
import {readQuickLinks} from '../lib/quickLinks.js';
import {readExEnabled, sourceUrl} from '../lib/sourceSite.js';
import InboxNavLink from './InboxNavLink.vue';
import UiIcon from './UiIcon.vue';
import PageMessage from './PageMessage.vue';
import SettingsSelect from './SettingsSelect.vue';
import {openPageSettings} from '../settingsOverlay.js';

const inbox = ref(readSubscriptionInbox(localStorage));
const unread = computed(() => inbox.value.entries.filter(item => !item.read).length);
const activeCount = computed(() => inbox.value.subscriptions.filter(item => !item.paused).length);
const params = new URLSearchParams(location.search);
const view = ref(subscriptionView(params.get('view')));
const selectedSource = ref(params.get('source') || '');
const activeSource = computed(() => inbox.value.subscriptions.find(item => item.url === selectedSource.value));
const sourceEntries = computed(() => activeSource.value
  ? inbox.value.entries.filter(item => item.sources.includes(activeSource.value.url)) : inbox.value.entries);
const sourceUnread = computed(() => sourceEntries.value.filter(item => !item.read).length);
const composerOpen = ref(!inbox.value.subscriptions.length && view.value === 'all');
const composerTrigger = ref(null);
const composerPanel = ref(null);
const composerMethod = ref('url');
const subscriptionInput = ref(null);
const filterDate = ref(/^\d{4}-\d{2}-\d{2}$/.test(params.get('date')) ? params.get('date') : '');
const filterTag = ref(params.get('tag')?.slice(0, 120) || '');
const visibleEntries = computed(() => sourceEntries.value.filter(item => {
  if (!(view.value === 'all' || (view.value === 'unseen' ? !item.read : item.later))) return false;
  if (filterDate.value && new Date(item.receivedAt).getTime() < new Date(`${filterDate.value}T00:00:00`).getTime()) return false;
  const tag = filterTag.value.trim().toLocaleLowerCase();
  return !tag || (item.tags || []).some(value => value.toLocaleLowerCase().includes(tag));
}).reverse());
const latestUnread = computed(() => visibleEntries.value.reduce((latest, item) =>
  !item.read && (!latest || new Date(item.receivedAt) > new Date(latest.receivedAt)) ? item : latest, null));
const urlInput = ref('');
const inputError = ref('');
const messages = ref(null);
const clearDialog = ref(null);
const refreshing = ref(false);
const scanErrors = ref({});
const pendingRemoval = ref('');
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
const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'short'});

function subscriptionSite(url) { return new URL(url).hostname; }

function setView(id) {
  view.value = id;
}

watch([view, activeSource, filterDate, filterTag], () => {
  history.replaceState(history.state, '', subscriptionsHref(view.value, activeSource.value?.url, {
    date: filterDate.value, tag: filterTag.value,
  }));
});

function selectSource(url) {
  selectedSource.value = url;
}

async function openComposer() {
  composerOpen.value = true;
  composerMethod.value = 'url';
  await nextTick();
  const target = subscriptionInput.value?.disabled ? composerPanel.value : subscriptionInput.value;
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
  const context = new URLSearchParams({from: 'subscriptions', subscriptionView: view.value});
  if (activeSource.value) context.set('subscriptionSource', activeSource.value.url);
  if (filterDate.value) context.set('subscriptionDate', filterDate.value);
  if (filterTag.value) context.set('subscriptionTag', filterTag.value);
  return context;
}

function rememberScroll(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = new URL(event.currentTarget.href);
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
    messages.value.show('import', `已导入「${link.label}」`);
  } catch (failure) { quickLinkError.value = failure.message; }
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
    pendingRemoval.value = '';
    if (remove && selectedSource.value === subscription.url) selectSource('');
  } catch { messages.value.show('action', '无法保存订阅变更，请检查浏览器存储', 'error'); }
}

async function changeEntries(id, action) {
  try {
    const source = activeSource.value?.url;
    await updateInbox(current => ({...current, entries: current.entries.map(item => (id !== null ? item.id !== id : source && !item.sources.includes(source)) ? item :
      action === 'later' ? {...item, later: !item.later} : {...item, read: true})}));
  } catch { messages.value.show('action', '无法保存画廊查看状态，请检查浏览器存储', 'error'); }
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
      clearDialog.value.close();
      messages.value.clear('undo');
      messages.value.show('action', '已清空画廊更新');
    } else if (removed) {
      messages.value.show('undo', '已删除画廊更新', 'success', 5000, {label: '撤销', run: async () => {
        try {
          await updateInbox(current => restoreSubscriptionEntry(current, removed, index));
          messages.value.show('action', '已恢复画廊更新');
        } catch { messages.value.show('action', '无法恢复画廊更新，请检查浏览器存储', 'error'); }
      }});
    }
  } catch {
    if (id === null) clearDialog.value.close();
    messages.value.show('action', '无法删除画廊更新，请检查浏览器存储', 'error');
  }
}

async function refreshAll(url = '') {
  if (refreshing.value || notificationBusy.value) return;
  const subscriptions = readSubscriptionInbox(localStorage).subscriptions.filter(item => !item.paused && (!url || item.url === url));
  if (!subscriptions.length) return;
  refreshing.value = true;
  if (url) delete scanErrors.value[url];
  else scanErrors.value = {};
  const scans = new Map();
  const scope = localStorage.getItem(galleryCacheScopeKey);
  try {
    for (const [index, subscription] of subscriptions.entries()) {
      messages.value.show('refresh', `正在检查第 ${index + 1} / ${subscriptions.length} 条订阅…`, 'info', 0);
      try {
        scans.set(subscription.url, await scanSubscription(subscription.url, target => requestSearchPage(target, {signal: AbortSignal.timeout(12000)})));
      } catch (failure) { scanErrors.value[subscription.url] = failure.message; }
      if (scope !== localStorage.getItem(galleryCacheScopeKey)) throw new Error('源站会话已变更，请重新刷新');
    }
    let added = 0;
    if (scans.size) {
      await updateInbox(current => {
        if (scope !== localStorage.getItem(galleryCacheScopeKey)) throw new Error('源站会话已变更，请重新刷新');
        const merged = applySubscriptionScans(current, scans, Date.now());
        added = merged.added;
        return merged.inbox;
      });
    }
    messages.value.show('refresh', `${scans.size} 条检查成功，${subscriptions.length - scans.size} 条失败，新增 ${added} 个画廊`, scans.size === subscriptions.length ? 'success' : 'info');
    if (added && readNtfySettings(localStorage).enabled) {
      pendingNotifications.value += added;
      await sendNotification();
    }
  } catch (failure) {
    messages.value.show('refresh', failure.message || '无法完成刷新', 'error');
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
    messages.value.show('notification', '新增摘要已发送');
  } catch (failure) {
    notificationError.value = failure.message;
    messages.value.show('notification', failure.message, 'error');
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
  } catch { quickLinkError.value = '无法读取快速导航，请刷新页面后重试'; }
}
onMounted(() => {
  document.title = '订阅中心 · Gallery Lens';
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
  window.removeEventListener('storage', onStorage);
  window.removeEventListener('pageshow', restoreInbox);
  window.removeEventListener('gallery-lens:settings-changed', loadQuickLinks);
});
</script>

<template>
  <div class="app-shell">
    <header class="site-header source-navigation-header">
      <a class="brand" href="/" aria-label="Gallery Lens，返回主页"><span class="brand-mark" aria-hidden="true"></span><div><strong>Gallery Lens</strong><small>在线图库检索</small></div></a>
      <nav class="header-actions" aria-label="页面导航">
        <a href="/"><UiIcon name="home" :size="15" /> 主页</a>
        <InboxNavLink active :unread-count="unread" />
        <button type="button" class="settings-trigger" @click="openPageSettings()"><UiIcon name="settings" :size="16" /> 系统配置</button>
      </nav>
    </header>
    <main class="subscription-inbox">
      <div class="inbox-intro">
        <h1>订阅中心</h1>
        <div class="inbox-intro-actions">
          <button v-if="inbox.subscriptions.length" type="button" class="settings-action-button" :disabled="refreshing || notificationBusy || !activeCount" @click="refreshAll()">
            <UiIcon name="reset" :size="16" />{{ refreshing ? '正在刷新…' : '刷新订阅' }}
          </button>
          <button ref="composerTrigger" type="button" class="primary-button" :aria-expanded="composerOpen" aria-controls="inbox-composer" @click="openComposer">
            <UiIcon name="plus" :size="16" /> 新建订阅
          </button>
        </div>
      </div>
      <PageMessage ref="messages" />
      <dialog ref="clearDialog" class="settings-dialog inbox-clear-dialog" aria-labelledby="inbox-clear-title">
        <h2 id="inbox-clear-title">清空全部画廊更新？</h2>
        <p>删除已获取的全部更新，包括稍后看。订阅仍会继续检查新的画廊。</p>
        <form method="dialog" class="inbox-entry-actions">
          <button class="settings-action-button" autofocus>取消</button>
          <button type="button" class="settings-action-button inbox-danger" @click="removeEntries()">确认清空</button>
        </form>
      </dialog>

      <div class="inbox-layout">
        <section class="inbox-feed" aria-labelledby="inbox-feed-title">
          <div class="inbox-feed-heading">
            <h2 id="inbox-feed-title">画廊更新</h2>
            <a v-if="latestUnread" class="inbox-latest" :href="galleryHref(latestUnread)" @click="rememberScroll">
              查看最新画廊 <UiIcon name="arrow-right" :size="15" />
            </a>
          </div>
          <div v-if="activeSource" class="inbox-feed-actions">
            <span>来源 · {{ activeSource.label }}</span>
            <button class="inbox-text-button" type="button" @click="selectSource('')">查看全部来源</button>
          </div>
          <div class="inbox-feed-toolbar">
            <div class="inbox-filters" role="group" aria-label="画廊筛选">
              <button v-for="[id, label, count] in [['all', '全部', sourceEntries.length], ['unseen', '未查看', sourceUnread], ['later', '稍后看']]" :key="id" type="button" :aria-pressed="view === id" @click="setView(id)">
                {{ label }}<span v-if="count">{{ count }}</span>
              </button>
            </div>
            <div class="inbox-feed-actions">
            <button v-if="sourceUnread" class="inbox-text-button" type="button" @click="changeEntries(null, 'read')">{{ activeSource ? '此来源标为已查看' : '全部标为已查看' }}</button>
            <button v-if="inbox.entries.length" type="button" class="inbox-text-button" @click="clearDialog.showModal()">清空全部</button>
            </div>
          </div>

          <div class="inbox-extra-filters">
            <label>获取时间从 <input v-model="filterDate" type="date" /></label>
            <label>标签 <input v-model="filterTag" type="search" maxlength="120" placeholder="输入标签" /></label>
            <button v-if="filterDate || filterTag" type="button" class="inbox-text-button" @click="filterDate = ''; filterTag = ''">清除筛选</button>
            <small v-if="filterTag">仅匹配源站结果中提供的标签</small>
          </div>

          <section v-show="composerOpen" id="inbox-composer" ref="composerPanel" class="inbox-composer" tabindex="-1" aria-labelledby="inbox-composer-title">
            <div class="inbox-composer-heading">
              <h3 id="inbox-composer-title">{{ inbox.subscriptions.length ? '添加订阅' : '添加第一条订阅' }}</h3>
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
              <label id="inbox-quick-link-label" for="inbox-quick-link">从快速导航导入</label>
              <div class="inbox-quick-actions">
                <SettingsSelect id="inbox-quick-link" v-model="quickLink" :disabled="refreshing" :options="quickLinksAvailable.map(item => ({value: item.url, label: item.label}))"
                  :placeholder="quickLinksAvailable.length ? '选择已保存的查询' : '暂无可导入的查询'" />
                <button class="primary-button" type="submit" :disabled="refreshing || !quickLink">导入 <UiIcon name="arrow-right" :size="15" /></button>
              </div>
              <p v-if="quickLinkError" class="form-error" role="alert">{{ quickLinkError }}</p>
            </form>
          </section>

          <ul v-if="visibleEntries.length" class="inbox-entries">
            <li v-for="item in visibleEntries" :key="item.id" :class="{'inbox-unread': !item.read}">
              <div class="inbox-entry-text">
                <div class="inbox-entry-meta">
                  <span v-if="!item.read" class="inbox-entry-new">未查看</span>
                  <time :datetime="new Date(item.receivedAt).toISOString()">{{ dateFormat.format(item.receivedAt) }}</time>
                </div>
                <a class="inbox-entry-title" :href="galleryHref(item)" @click="rememberScroll">{{ item.title }}</a>
                <small v-if="item.sources.some(url => subscriptionLabels.has(url))">来源：{{ item.sources.map(url => subscriptionLabels.get(url)).filter(Boolean).join(' · ') }}</small>
              </div>
              <div class="inbox-entry-actions">
                <button v-if="!item.read" type="button" class="inbox-text-button" @click="changeEntries(item.id, 'read')"><UiIcon name="check" :size="15" />标为已查看</button>
                <button type="button" class="inbox-text-button" :aria-pressed="item.later" @click="changeEntries(item.id, 'later')"><UiIcon name="bookmark" :size="15" />{{ item.later ? '移出稍后看' : '稍后看' }}</button>
                <button type="button" class="inbox-text-button" aria-label="删除画廊更新" title="删除画廊更新" @click="removeEntries(item.id)"><UiIcon name="x" :size="16" /></button>
              </div>
            </li>
          </ul>
          <div v-else-if="filterDate || filterTag || !composerOpen || view !== 'all'" class="inbox-empty">
            <span class="inbox-empty-icon"><UiIcon :name="view === 'later' ? 'bookmark' : 'image'" :size="22" /></span>
            <div>
              <h3>{{ view === 'unseen' ? '暂无未查看的画廊' : view === 'later' ? '暂无稍后看的画廊' : '暂无新增画廊' }}</h3>
              <p v-if="filterDate || filterTag">没有符合筛选条件的更新</p>
              <p v-else-if="view === 'later'">在画廊更新中选择「稍后看」</p>
              <p v-else-if="view === 'all'">{{ inbox.subscriptions.length ? '刷新订阅后，新发现的画廊会出现在这里' : '新建一条订阅，开始跟踪画廊更新' }}</p>
            </div>
          </div>
        </section>

        <aside class="inbox-management" aria-labelledby="inbox-management-title">
          <div class="inbox-management-heading">
            <h2 id="inbox-management-title">管理订阅</h2>
            <span v-if="inbox.subscriptions.length">{{ activeCount }} 条启用</span>
          </div>
          <ul v-if="inbox.subscriptions.length" class="subscription-list">
            <li v-for="subscription in inbox.subscriptions" :key="subscription.url">
              <button type="button" class="inbox-source-title" :aria-pressed="activeSource?.url === subscription.url" title="查看此订阅的更新" @click="selectSource(subscription.url)">{{ subscription.label }} <UiIcon name="arrow-right" :size="13" /></button>
              <small class="inbox-source-meta"><span class="inbox-source-dot" :class="{'is-paused': subscription.paused}" aria-hidden="true"></span>{{ subscriptionSite(subscription.url) }} · {{ subscription.paused ? '已暂停' : subscription.checkedAt === null ? '尚未刷新' : `最近检查 ${dateFormat.format(subscription.checkedAt)}` }}</small>
              <small v-if="subscription.limited">上次检查覆盖前 {{ monitorPageLimit }} 页</small>
              <p v-if="scanErrors[subscription.url]" class="form-error" role="alert">{{ scanErrors[subscription.url] }}</p>
              <div class="inbox-source-actions">
                <a :href="searchHref(subscription)" class="inbox-text-button" :aria-label="`打开搜索：${subscription.label}`" @click="rememberScroll">打开搜索</a>
                <button type="button" class="inbox-text-button" :disabled="refreshing || notificationBusy || subscription.paused" @click="refreshAll(subscription.url)">{{ scanErrors[subscription.url] ? '重试此订阅' : '刷新此订阅' }}</button>
                <button class="inbox-text-button" type="button" :disabled="refreshing" @click="changeSubscription(subscription)">{{ subscription.paused ? '恢复订阅' : '暂停订阅' }}</button>
                <template v-if="pendingRemoval === subscription.url">
                  <button class="inbox-text-button" type="button" :disabled="refreshing" @click="changeSubscription(subscription, true)">确认取消</button>
                  <button class="inbox-text-button" type="button" @click="pendingRemoval = ''">保留订阅</button>
                </template>
                <button v-else class="inbox-text-button" type="button" :disabled="refreshing" @click="pendingRemoval = subscription.url">取消订阅</button>
              </div>
            </li>
          </ul>
          <div v-else class="inbox-no-sources"><UiIcon name="list" :size="16" /> 暂无订阅</div>
          <p v-if="!inbox.subscriptions.length || inbox.subscriptions.every(item => item.checkedAt === null)" class="inbox-baseline">
            <UiIcon name="info-circle" :size="16" />
            <span>首次刷新会记录已有结果，之后只收录新增画廊</span>
          </p>
          <button class="inbox-notification-link" type="button" @click="openPageSettings('ntfy')">
            <UiIcon name="settings" :size="16" /> 通知设置 <UiIcon name="arrow-right" :size="15" />
          </button>
          <button v-if="pendingNotifications && notificationError" type="button" class="inbox-text-button" :disabled="refreshing || notificationBusy" @click="sendNotification">重试发送摘要</button>
        </aside>
      </div>
    </main>
    <footer class="site-footer"><span>Gallery Lens <span class="footer-dot">·</span> E-Hentai 图库搜索与浏览</span><nav class="footer-links" aria-label="页脚导航"><a href="https://github.com/01Petard/E-Hentai-Fetcher" target="_blank" rel="noopener noreferrer"><UiIcon name="blog" :size="13" /> 项目地址</a></nav></footer>
  </div>
</template>

<style scoped>
.app-shell > .subscription-inbox {
  --inbox-radius: 0;
  width: min(1160px, calc(100% - 64px));
  margin: 0 auto;
  padding: clamp(var(--space-5), 4vw, var(--space-7)) 0 clamp(44px, 6vw, 72px);
}

.inbox-intro {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-5);
  padding-bottom: var(--space-5);
  border-bottom: 1px solid var(--border);
}
.inbox-intro h1 { margin: 0; font-size: var(--fs-page); }
.inbox-intro-actions, .inbox-entry-actions, .inbox-source-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2) var(--space-3); }
.inbox-intro-actions :is(.primary-button, .settings-action-button) { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-height: 40px; height: 40px; padding: 0 var(--space-4); border: 1px solid transparent; border-radius: var(--radius-3); font-size: var(--fs-body); line-height: var(--lh-heading); white-space: nowrap; }
.inbox-intro-actions .settings-action-button { border-color: var(--border); }
.inbox-intro-actions svg { width: 16px; height: 16px; flex: none; }

.inbox-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(256px, 310px);
  align-items: start;
  gap: clamp(var(--space-6), 4vw, 56px);
  margin-top: clamp(var(--space-6), 4vw, 46px);
}
.inbox-feed-heading, .inbox-management-heading, .inbox-composer-heading, .inbox-composer-submit {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}
.inbox-feed-heading h2, .inbox-management-heading h2, .inbox-composer h3 { margin: 0; color: var(--text-primary); }
.inbox-feed-heading h2 { font-size: var(--fs-body); }
.inbox-latest, .inbox-notification-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-accent);
  text-decoration: none;
  font-size: var(--fs-body);
  font-weight: var(--weight-semibold);
}
.inbox-latest { min-height: 34px; }
.inbox-latest:hover, .inbox-notification-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.inbox-feed-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  margin-top: var(--space-3);
  border-bottom: 1px solid var(--border);
}
.inbox-extra-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 16px 0; }
.inbox-extra-filters label { display: flex; align-items: center; gap: 8px; }
.inbox-extra-filters input { min-width: 0; color: var(--text-primary); background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; }
.inbox-filters { display: flex; align-items: stretch; gap: 19px; }
.inbox-filters button, .inbox-text-button {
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
.inbox-filters button {
  min-height: 40px;
  height: 40px;
  padding: 0 var(--space-1);
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
}
.inbox-filters button[aria-pressed='true'] { color: var(--text-accent); border-color: currentColor; font-weight: var(--weight-bold); }
.inbox-filters span { padding: 1px var(--space-2); border-radius: var(--radius-4); background: var(--surface-soft); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.inbox-text-button { padding: var(--space-1) var(--space-2); min-height: 32px; border-radius: var(--radius-2); white-space: nowrap; }
.inbox-text-button:hover:not(:disabled) { color: var(--text-primary); background: var(--surface-hover); }
.inbox-text-button[aria-pressed='true'] { color: var(--text-accent); background: var(--surface-selected); }
.inbox-text-button:disabled { opacity: .5; cursor: default; }
.inbox-feed-actions { margin-left: auto; display: flex; gap: var(--space-2); }
.inbox-clear-dialog { width: min(410px, calc(100% - 32px)); padding: var(--space-5); }
.inbox-clear-dialog h2 { margin: 0; font-size: var(--fs-body); font-weight: var(--weight-semibold); }
.inbox-clear-dialog p { margin: var(--space-3) 0 var(--space-5); }
.inbox-danger { color: var(--text-danger); }

.inbox-composer {
  margin: var(--space-5) 0 var(--space-3);
  padding: clamp(var(--space-4), 3vw, var(--space-5));
  border: 1px solid var(--border);
  border-radius: var(--inbox-radius);
  background: var(--surface);
}
.inbox-composer h3 { font-size: var(--fs-section); }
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
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-2) var(--space-4) var(--space-3);
  border-bottom: 1px solid var(--border);
  border-inline-start: 2px solid transparent;
}
.inbox-entries li.inbox-unread { border-inline-start-color: var(--ink-900); background: var(--paper-1); }
.inbox-entry-text, .subscription-list li { display: grid; gap: var(--space-1); overflow-wrap: anywhere; }
.inbox-entry-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.inbox-entry-meta, .inbox-entry-text small, .subscription-list small { color: var(--text-secondary); font-size: var(--fs-caption); }
.inbox-entry-new { color: var(--text-accent); font-weight: var(--weight-bold); }
.inbox-entry-title, .subscription-list .inbox-source-title { color: var(--text-primary); font-weight: var(--weight-semibold); text-decoration: none; }
.inbox-entry-title { font-size: var(--fs-title); line-height: var(--lh-body); }
.inbox-entry-title:hover, .subscription-list .inbox-source-title:hover { color: var(--text-accent); text-decoration: underline; text-underline-offset: 3px; }
.inbox-entry-actions { justify-content: end; gap: var(--space-1) var(--space-1); }
.inbox-entry-actions button, .inbox-source-actions :is(button, a) { font-size: var(--fs-caption); text-decoration: none; }

.inbox-empty {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: clamp(var(--space-5), 4vw, var(--space-7)) var(--space-3);
  border-bottom: 1px solid var(--border);
}
.inbox-empty-icon { flex: none; display: grid; place-items: center; width: 43px; height: 43px; border-radius: var(--radius-3); color: var(--text-accent); background: var(--surface-soft); }
.inbox-empty h3 { margin: 0; font-size: var(--fs-title); }
.inbox-empty p { margin: var(--space-1) 0 0; color: var(--text-secondary); font-size: var(--fs-body); }

.inbox-management { min-width: 0; padding-inline-start: clamp(16px, 3vw, 32px); border-inline-start: 1px solid var(--border); }
.inbox-management-heading { padding: var(--space-1) 0 var(--space-4); border-bottom: 1px solid var(--border); }
.inbox-management-heading h2 { font-size: var(--fs-body); }
.inbox-management-heading span { color: var(--text-secondary); font-size: var(--fs-caption); font-variant-numeric: tabular-nums; }
.subscription-list li { padding: var(--space-3) 0; border-bottom: 1px solid var(--border); }
.subscription-list .inbox-source-title { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); font-size: var(--fs-body); border: 0; background: none; padding: 0; text-align: start; cursor: pointer; }
.subscription-list .inbox-source-title[aria-pressed="true"] { color: var(--text-accent); }
.subscription-list .inbox-source-title svg { flex: none; align-self: center; color: var(--text-accent); }
.subscription-list .form-error { margin: 0; }
.inbox-source-meta { display: flex; align-items: center; gap: var(--space-2); }
.inbox-source-dot { width: 6px; height: 6px; border-radius: var(--radius-round); flex: none; background: var(--status-active); }
.inbox-source-dot.is-paused { background: var(--status-inactive); }
.inbox-source-actions { margin-inline-start: -6px; }
.inbox-no-sources { display: flex; gap: var(--space-2); align-items: center; padding: var(--space-4) 0; border-bottom: 1px solid var(--border); color: var(--text-secondary); font-size: var(--fs-body); }
.inbox-baseline { display: flex; align-items: start; gap: var(--space-2); margin: var(--space-4) 0 0; color: var(--text-secondary); font-size: var(--fs-caption); line-height: var(--lh-reading); }
.inbox-baseline svg { flex: none; margin-top: 2px; }
.inbox-notification-link { min-height: 32px; margin-top: var(--space-4); padding: 0; border: 0; background: transparent; font-family: inherit; cursor: pointer; }
.inbox-notification-link svg:last-child { margin-left: var(--space-1); }

.subscription-inbox :is(a, button, textarea, select):focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
@media (max-width: 820px) {
  .inbox-layout { grid-template-columns: minmax(0, 1fr); gap: var(--space-6); }
  .inbox-management { padding: 0; border-inline-start: 0; }
}
@media (max-width: 560px) {
  .app-shell > .subscription-inbox { width: calc(100% - 28px); padding-top: var(--space-4); }
  .inbox-intro { padding-bottom: var(--space-4); }
  .inbox-intro-actions :is(.primary-button, .settings-action-button), .inbox-methods button { min-height: 44px; height: 44px; }
  .inbox-feed-heading h2 { font-size: var(--fs-section); }
  .inbox-entries li { grid-template-columns: minmax(0, 1fr); }
  .inbox-entry-actions { justify-content: start; margin-inline-start: -6px; }
  .inbox-source-actions button, .inbox-entry-actions button { min-height: 40px; }
}
</style>
