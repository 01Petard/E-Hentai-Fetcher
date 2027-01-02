<!--
  [INPUT]: 使用全站通知。接收画廊标题和种子页地址并使用其指定的源站。
  [OUTPUT]: 预取并展示种子列表，按画廊标题保存代理下载的种子。详情页操作栏无种子时禁用入口。
  [POS]: 首页和详情页共用的种子下载按钮与下拉列表。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {showMessage} from '../lib/pageMessages.js';
import {computed, onMounted, onUnmounted, ref, useId} from 'vue';
import {parseTorrents} from '../lib/parseTorrents.js';
import UiIcon from './UiIcon.vue';
import LoadingIndicator from './LoadingIndicator.vue';
import {readLoadingStyle} from '../lib/loadingStyle.js';
import {sourcePageUrl, sourceUrl} from '../lib/sourceSite.js';

const props = defineProps({
  item: {type: Object, required: true},
  label: {type: String, default: '下载种子'},
  actionFirst: Boolean,
  iconSize: {type: Number, default: 16},
});

const trigger = ref(null);
const dropdown = ref(null);
const dropdownId = useId();
const data = ref(null);
const loading = ref(false);
const loadingStyle = ref(readLoadingStyle());
const error = ref('');
const downloading = ref('');
const count = computed(() => data.value?.items.length ?? props.item.torrentCount);
const unavailable = computed(() => props.actionFirst && (!props.item.torrentUrl || count.value === 0));
let requestVersion = 0;
let site;
let observer;
let cancelPrefetch = () => {};

function torrentPageUrl() {
  const {torrentUrl} = props.item;
  return sourcePageUrl(torrentUrl) || sourceUrl(torrentUrl) || '';
}

async function loadTorrents() {
  const url = torrentPageUrl();
  if (!url) return;
  loadingStyle.value = readLoadingStyle();
  const version = ++requestVersion;
  data.value = null;
  error.value = '';
  loading.value = true;
  try {
    site = new URL(url).hostname;
    const response = await fetch('/fetch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url, userAgent: navigator.userAgent, extended: false}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '本地请求失败');
    if (result.status !== 200) throw new Error(`种子页返回 HTTP ${result.status}`);
    const parsed = parseTorrents(result.body);
    if (!parsed.hasList) throw new Error('响应中没有找到种子列表');
    if (version !== requestVersion) return;
    data.value = parsed;
    if (unavailable.value) dropdown.value?.hidePopover();
  } catch (failure) {
    if (version === requestVersion) error.value = failure.message || '获取种子失败';
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

function prefetchTorrents() {
  cancelPrefetch();
  if (data.value || loading.value || error.value) return;
  void loadTorrents();
}

onMounted(() => {
  if (!props.actionFirst || unavailable.value || !torrentPageUrl()) return;
  if ('requestIdleCallback' in window) {
    const idle = requestIdleCallback(prefetchTorrents, {timeout: 1500});
    cancelPrefetch = () => cancelIdleCallback(idle);
  } else {
    const timer = setTimeout(prefetchTorrents, 400);
    cancelPrefetch = () => clearTimeout(timer);
  }
});

function positionDropdown() {
  const anchor = trigger.value.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const panel = dropdown.value;
  const bounds = panel.getBoundingClientRect();
  const width = props.actionFirst ? bounds.width : Math.min(660, viewportWidth - 24);
  const action = props.actionFirst && panel.querySelector('.torrent-download')?.getBoundingClientRect();
  const alignedLeft = action
    ? anchor.left + anchor.width / 2 - (action.left - bounds.left + action.width / 2)
    : anchor.left;
  const below = viewportHeight - anchor.bottom - 18;
  const above = anchor.top - 18;
  const placeAbove = below < 180 && above > below;
  const left = Math.max(12, Math.min(alignedLeft, viewportWidth - width - 12));

  Object.assign(dropdown.value.style, {
    width: props.actionFirst ? 'max-content' : `${width}px`,
    left: `${left}px`,
    top: placeAbove ? 'auto' : `${anchor.bottom + 6}px`,
    bottom: placeAbove ? `${viewportHeight - anchor.top + 6}px` : 'auto',
    maxHeight: `${Math.max(0, Math.min(360, placeAbove ? above : below))}px`,
  });
}

function stopPositioning() {
  observer?.disconnect();
  window.removeEventListener('scroll', positionDropdown, true);
  window.removeEventListener('resize', positionDropdown);
}

function onBeforeToggle(event) {
  if (event.newState === 'open') {
    if (props.actionFirst) {
      observer = new ResizeObserver(positionDropdown);
      observer.observe(dropdown.value);
    }
    positionDropdown();
    window.addEventListener('scroll', positionDropdown, true);
    window.addEventListener('resize', positionDropdown);
    cancelPrefetch();
    if (!data.value && !loading.value) void loadTorrents();
  } else {
    requestVersion++;
    loading.value = false;
    stopPositioning();
  }
}

onUnmounted(() => {
  cancelPrefetch();
  requestVersion++;
  stopPositioning();
});

async function downloadTorrent(torrent) {
  downloading.value = torrent.downloadUrl;
  try {
    const response = await fetch('/api/torrent-download', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url: torrent.downloadUrl, userAgent: navigator.userAgent, site}),
    });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || '种子文件下载失败');
    }
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = objectUrl;
    const title = (props.item.title || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
    const encoder = new TextEncoder();
    let filename = '';
    for (const char of title) {
      if (encoder.encode(filename + char).length > 247) break;
      filename += char;
    }
    link.download = filename ? `${filename}.torrent` : torrent.filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
  } catch (failure) {
    showMessage('torrent-download', failure.message || '种子文件下载失败', 'error');
  } finally {
    downloading.value = '';
  }
}
</script>

<template>
  <button ref="trigger" v-bind="$attrs" type="button" :disabled="unavailable" :popovertarget="dropdownId" @pointerenter="prefetchTorrents" @focus="prefetchTorrents" @click.stop>
    <UiIcon :name="actionFirst ? 'magnet' : 'download'" :size="iconSize"/>{{ unavailable ? '暂无种子' : label }}
    <span v-if="actionFirst && !unavailable && count != null" class="torrent-count">{{ count }}</span>
  </button>
  <div :id="dropdownId" ref="dropdown" class="torrent-dropdown" :class="{'action-first': actionFirst}" popover="auto" role="region" aria-label="种子列表"
       @beforetoggle="onBeforeToggle" @click.stop>
    <div v-if="loading" class="torrent-dropdown-state" role="status">
      <LoadingIndicator :variant="loadingStyle"/>正在读取种子列表…
    </div>
    <div v-else-if="error" class="torrent-dropdown-state torrent-dropdown-error ui-state" role="alert">
      <UiIcon name="alert" :size="22"/><strong>无法加载种子列表</strong><p>{{ error }}</p>
      <button type="button" class="settings-action-button" @click="loadTorrents">重试</button>
    </div>
    <p v-else-if="!data?.items.length" class="torrent-dropdown-state ui-state"><UiIcon name="magnet" :size="22"/>这个画廊当前没有可下载的种子</p>
    <template v-else>
      <article v-for="torrent in data.items" :key="torrent.downloadUrl" class="torrent-entry">
        <div class="torrent-entry-heading">
          <strong :title="torrent.name">{{ torrent.name }}</strong>
          <span v-if="torrent.outdated" class="torrent-outdated">已过期</span>
        </div>
        <div class="torrent-facts">
          <span class="torrent-size">{{ torrent.size || '大小未知' }}</span>
          <span class="torrent-seeds" :class="{'has-seeds': Number(torrent.seeds) > 0}">做种 {{ torrent.seeds || '0' }}</span>
          <span>连接 {{ torrent.peers || '0' }}</span>
          <span>下载 {{ torrent.downloads || '0' }}</span>
          <span>发布 {{ torrent.posted || '未知' }}</span>
          <span v-if="torrent.uploader">上传者 {{ torrent.uploader }}</span>
        </div>
        <button type="button" class="torrent-download" :aria-busy="downloading === torrent.downloadUrl" :disabled="Boolean(downloading)" @click="downloadTorrent(torrent)">
          <UiIcon name="download" :size="15"/>{{ downloading === torrent.downloadUrl ? '下载中…' : '下载种子' }}
        </button>
      </article>
    </template>
  </div>
</template>

<style scoped>
.torrent-count {
  margin-left: auto;
  min-width: 1.6em;
  padding: 0 .45em;
  border-radius: 1em;
  background: var(--warning-badge-bg);
  color: var(--warning-badge-text);
  font-size: var(--fs-caption);
  font-weight: var(--weight-bold);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
.torrent-size, .torrent-seeds { font-weight: var(--weight-bold); color: var(--text-primary); }
.torrent-seeds.has-seeds { color: var(--text-accent); }
.detail-title-actions button.detail-title-action:disabled {
  opacity: .55;
  color: var(--text-muted);
  background: transparent;
  cursor: not-allowed;
}
.torrent-dropdown.action-first { max-width: calc(100% - 24px); }
.action-first .torrent-entry {
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas: 'action name' 'action facts';
}
.action-first .torrent-entry-heading { min-width: min(240px, calc(100vw - 170px)); }
</style>
