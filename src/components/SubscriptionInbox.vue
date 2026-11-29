<!--
  [INPUT]: 读取本机订阅、搜索代理和 ntfy 配置。
  [OUTPUT]: 提供订阅管理、手动刷新、收件箱和未读数。
  [POS]: 首页的订阅收件箱弹窗。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onMounted, onUnmounted, ref, watch} from 'vue';
import {addSubscriptions, applySubscriptionScans, inboxKey, monitorPageLimit, readSubscriptionInbox, scanSubscription} from '../lib/subscriptionInbox.js';
import {ntfyKey, publishNtfy, validateNtfySettings} from '../lib/ntfyNotifications.js';
import {requestSearchPage} from '../lib/searchConnection.js';
import {galleryCacheScopeKey} from '../lib/galleryDetails.js';
import {localGalleryUrl} from '../lib/parseDetails.js';
import UiIcon from './UiIcon.vue';

const emit = defineEmits(['unread']);
const dialog = ref(null);
const inbox = ref(readSubscriptionInbox(localStorage));
const unread = computed(() => inbox.value.entries.filter(item => !item.read).length);
const activeCount = computed(() => inbox.value.subscriptions.filter(item => !item.paused).length);
const view = ref('all');
const visibleEntries = computed(() => inbox.value.entries.filter(item => view.value === 'all' || (view.value === 'unread' ? !item.read : item.later)).slice().reverse());
const urlInput = ref('');
const inputError = ref('');
const refreshStatus = ref('');
const actionError = ref('');
const refreshing = ref(false);
const scanErrors = ref({});
const pendingRemoval = ref('');
const notificationError = ref('');
const notificationStatus = ref('');
const notificationBusy = ref(false);
const notificationDetails = ref(null);
const pendingNotifications = ref(0);
let notificationSettings = {topic: '', token: '', enabled: false};
try {
  const stored = JSON.parse(localStorage.getItem(ntfyKey));
  if (stored) notificationSettings = validateNtfySettings(stored);
} catch { /* Keep push disabled if the saved configuration cannot be read. */ }
const notificationDraft = ref({...notificationSettings});
const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'short'});

function subscriptionSite(url) { return new URL(url).hostname; }

function open() {
  if (!dialog.value.open) dialog.value.showModal();
}

function onStorage(event) {
  if (event.key === inboxKey || event.key === null) inbox.value = readSubscriptionInbox(localStorage);
}

// Network requests finish before the write. Merge with the latest browser state inside the lock.
function updateInbox(update) {
  const save = () => {
    const next = update(readSubscriptionInbox(localStorage));
    localStorage.setItem(inboxKey, JSON.stringify(next));
    inbox.value = next;
  };
  return navigator.locks?.request(inboxKey, save) ?? Promise.resolve().then(save);
}

async function addLinks() {
  inputError.value = '';
  const urls = urlInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!urls.length) { inputError.value = '请输入至少一个结果页链接。'; return; }
  try {
    await updateInbox(current => addSubscriptions(current, urls));
    urlInput.value = '';
  } catch (failure) { inputError.value = failure.message; }
}

async function changeSubscription(subscription, remove = false) {
  actionError.value = '';
  try {
    await updateInbox(current => ({...current, subscriptions: remove
      ? current.subscriptions.filter(item => item.url !== subscription.url)
      : current.subscriptions.map(item => item.url === subscription.url ? {...item, paused: !item.paused} : item)}));
    pendingRemoval.value = '';
  } catch { actionError.value = '无法保存订阅变更，请检查浏览器存储。'; }
}

async function changeEntries(id, action) {
  actionError.value = '';
  try {
    await updateInbox(current => ({...current, entries: current.entries.map(item => (id !== null && item.id !== id) ? item :
      action === 'later' ? {...item, later: !item.later} : {...item, read: true})}));
  } catch { actionError.value = '无法保存收件箱状态，请检查浏览器存储。'; }
}

async function refreshAll() {
  if (refreshing.value) return;
  const subscriptions = readSubscriptionInbox(localStorage).subscriptions.filter(item => !item.paused);
  if (!subscriptions.length) return;
  refreshing.value = true;
  actionError.value = '';
  scanErrors.value = {};
  const scans = new Map();
  const scope = localStorage.getItem(galleryCacheScopeKey);
  try {
    for (const [index, subscription] of subscriptions.entries()) {
      refreshStatus.value = `正在检查第 ${index + 1} / ${subscriptions.length} 条订阅…`;
      try {
        scans.set(subscription.url, await scanSubscription(subscription.url, target => requestSearchPage(target, {signal: AbortSignal.timeout(12000)})));
      } catch (failure) { scanErrors.value[subscription.url] = failure.message; }
      if (scope !== localStorage.getItem(galleryCacheScopeKey)) throw new Error('源站会话已变更，请重新刷新。');
    }
    let added = 0;
    if (scans.size) {
      await updateInbox(current => {
        if (scope !== localStorage.getItem(galleryCacheScopeKey)) throw new Error('源站会话已变更，请重新刷新。');
        const merged = applySubscriptionScans(current, scans, Date.now());
        added = merged.added;
        return merged.inbox;
      });
    }
    refreshStatus.value = `${scans.size} 条检查成功，${subscriptions.length - scans.size} 条失败，新增 ${added} 个画廊。`;
    if (added && notificationSettings.enabled) {
      pendingNotifications.value += added;
      await sendNotification();
    }
  } catch (failure) {
    refreshStatus.value = '';
    actionError.value = failure.message || '无法完成刷新。';
  } finally { refreshing.value = false; }
}

function saveNotificationSettings() {
  notificationError.value = '';
  notificationStatus.value = '';
  try {
    const draft = notificationDraft.value;
    const settings = draft.enabled || draft.topic.trim() || draft.token.trim() ? validateNtfySettings(draft) : {topic: '', token: '', enabled: false};
    localStorage.setItem(ntfyKey, JSON.stringify(settings));
    notificationSettings = settings;
    notificationStatus.value = '通知设置已保存。';
  } catch (failure) { notificationError.value = failure.message; }
}

async function sendNotification(test = false) {
  if (notificationBusy.value) return;
  notificationError.value = '';
  notificationStatus.value = '';
  notificationBusy.value = true;
  const count = test ? 0 : pendingNotifications.value;
  try {
    await publishNtfy(test ? notificationDraft.value : notificationSettings, {count, click: new URL('/?inbox=1', location.origin).href});
    if (!test) pendingNotifications.value -= count;
    notificationStatus.value = test ? '测试通知已发送。' : '新增摘要已发送。';
  } catch (failure) {
    notificationError.value = failure.message;
    notificationDetails.value.open = true;
  }
  finally { notificationBusy.value = false; }
}

watch(unread, count => emit('unread', count), {immediate: true});
onMounted(() => window.addEventListener('storage', onStorage));
onUnmounted(() => window.removeEventListener('storage', onStorage));
defineExpose({open});
</script>

<template>
  <dialog ref="dialog" class="settings-dialog subscription-inbox" aria-labelledby="subscription-inbox-title">
    <div class="dialog-heading">
      <h2 id="subscription-inbox-title">订阅收件箱</h2>
      <button type="button" class="close-button" aria-label="关闭收件箱" @click="dialog.close()"><UiIcon name="x" :size="20" /></button>
    </div>
    <div class="subscription-inbox-body">
      <div class="subscription-toolbar">
        <button type="button" class="primary-button" :disabled="refreshing || notificationBusy || !activeCount" @click="refreshAll">{{ refreshing ? '正在刷新…' : '刷新全部订阅' }}</button>
        <button type="button" class="settings-action-button" :disabled="!unread" @click="changeEntries(null, 'read')">全部标为已读</button>
      </div>
      <p v-if="refreshStatus" role="status">{{ refreshStatus }}</p>
      <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
      <details class="subscription-controls" :open="!inbox.subscriptions.length || undefined">
        <summary>管理订阅 · {{ inbox.subscriptions.length }} 条</summary>
        <form class="subscription-form" @submit.prevent="addLinks">
          <label for="subscription-urls">画廊查询或搜索结果链接</label>
          <textarea id="subscription-urls" v-model="urlInput" rows="3" :disabled="refreshing" aria-describedby="subscription-urls-hint" :aria-invalid="Boolean(inputError)" />
          <p id="subscription-urls-hint">每行一个源站链接。订阅从结果首页开始检查，首次刷新只建立基准。</p>
          <p v-if="inputError" class="form-error" role="alert">{{ inputError }}</p>
          <button type="submit" class="settings-action-button" :disabled="refreshing">添加订阅</button>
        </form>
        <ul v-if="inbox.subscriptions.length" class="subscription-list">
          <li v-for="subscription in inbox.subscriptions" :key="subscription.url">
            <a :href="subscription.url" target="_blank" rel="noopener noreferrer">{{ subscription.label }}</a>
            <small>{{ subscriptionSite(subscription.url) }} · {{ subscription.paused ? '已暂停' : subscription.checkedAt === null ? '尚未刷新' : `最近检查 ${dateFormat.format(subscription.checkedAt)}` }}</small>
            <small v-if="subscription.limited">上次检查覆盖前 {{ monitorPageLimit }} 页。</small>
            <p v-if="scanErrors[subscription.url]" class="form-error">{{ scanErrors[subscription.url] }}</p>
            <div class="subscription-toolbar">
              <button class="settings-action-button" type="button" :disabled="refreshing" @click="changeSubscription(subscription)">{{ subscription.paused ? '恢复订阅' : '暂停订阅' }}</button>
              <template v-if="pendingRemoval === subscription.url">
                <button class="settings-action-button" type="button" :disabled="refreshing" @click="changeSubscription(subscription, true)">确认取消</button>
                <button class="settings-action-button" type="button" @click="pendingRemoval = ''">保留订阅</button>
              </template>
              <button v-else class="settings-action-button" type="button" :disabled="refreshing" @click="pendingRemoval = subscription.url">取消订阅</button>
            </div>
          </li>
        </ul>
      </details>
      <details ref="notificationDetails" class="subscription-controls">
        <summary>ntfy 浏览器通知</summary>
        <form class="subscription-form" @submit.prevent="saveNotificationSettings">
          <label><input v-model="notificationDraft.enabled" type="checkbox" /> 有新增时发送摘要</label>
          <label for="ntfy-topic">ntfy.sh 主题</label>
          <input id="ntfy-topic" v-model.trim="notificationDraft.topic" type="text" spellcheck="false" maxlength="64" />
          <label for="ntfy-token">访问令牌（可选）</label>
          <input id="ntfy-token" v-model.trim="notificationDraft.token" type="password" autocomplete="off" />
          <p>在 ntfy 网页订阅同一主题并允许桌面通知。摘要只包含新增数量。</p>
          <div class="subscription-toolbar">
            <button class="settings-action-button" type="submit" :disabled="notificationBusy || refreshing">保存通知设置</button>
            <button class="settings-action-button" type="button" :disabled="notificationBusy || refreshing" @click="sendNotification(true)">发送测试通知</button>
            <button v-if="pendingNotifications" class="settings-action-button" type="button" :disabled="notificationBusy || refreshing" @click="sendNotification()">重试发送摘要</button>
            <a href="https://ntfy.sh/app" target="_blank" rel="noopener noreferrer">打开 ntfy 网页</a>
          </div>
          <p v-if="notificationError" class="form-error" role="alert">{{ notificationError }}</p>
          <p v-if="notificationStatus" role="status">{{ notificationStatus }}</p>
        </form>
      </details>
      <div class="subscription-toolbar" role="group" aria-label="收件箱筛选">
        <button v-for="[id, label] in [['all', '全部'], ['unread', `未读 (${unread})`], ['later', '稍后看']]" :key="id" type="button" class="settings-action-button" :aria-pressed="view === id" @click="view = id">{{ label }}</button>
      </div>
      <ul v-if="visibleEntries.length" class="subscription-list inbox-entries">
        <li v-for="item in visibleEntries" :key="item.id" :class="{'inbox-unread': !item.read}">
          <a :href="localGalleryUrl(item.url)">{{ item.title }}</a>
          <small>{{ item.read ? '已读' : '未读' }} · {{ dateFormat.format(item.receivedAt) }}</small>
          <div class="subscription-toolbar">
            <button v-if="!item.read" type="button" class="settings-action-button" @click="changeEntries(item.id, 'read')">标为已读</button>
            <button type="button" class="settings-action-button" :aria-pressed="item.later" @click="changeEntries(item.id, 'later')">{{ item.later ? '移出稍后看' : '加入稍后看' }}</button>
          </div>
        </li>
      </ul>
      <p v-else class="subscription-empty">{{ view === 'unread' ? '暂无未读画廊。' : view === 'later' ? '暂无稍后看的画廊。' : '暂无新增画廊。' }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.subscription-inbox { width: min(700px, calc(100% - 24px)); max-height: min(85dvh, 780px); overflow: auto; }
.subscription-inbox :deep(.dialog-heading) { position: sticky; top: 0; z-index: 1; background: var(--surface); padding: 14px 20px; }
.subscription-inbox h2 { margin: 0; }
.subscription-inbox-body { display: grid; gap: 14px; padding: 14px 20px 20px; }
.subscription-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.subscription-controls { padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; }
.subscription-controls summary { font-weight: 700; cursor: pointer; }
.subscription-form { display: grid; gap: 6px; margin: 12px 0; }
.subscription-form :is(input:not([type='checkbox']), textarea) { width: 100%; padding: 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); color: inherit; font: inherit; }
.subscription-form > button { justify-self: start; }
.subscription-inbox-body p { margin: 0; }
.subscription-list { display: grid; gap: 8px; padding: 0; margin: 0; list-style: none; }
.subscription-list li { display: grid; gap: 6px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; overflow-wrap: anywhere; }
.subscription-list small, .subscription-empty { color: var(--text-secondary); }
.subscription-inbox a { color: var(--text-accent); }
.inbox-unread { background: var(--surface-soft); }
.subscription-toolbar [aria-pressed='true'] { border-color: var(--border-strong); }
</style>
