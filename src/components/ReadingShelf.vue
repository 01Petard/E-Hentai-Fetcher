<!--
  [INPUT]: 使用 UiIcon。复用 ConfirmDialog。使用全站通知。当前站点的本机阅读记录与隐私偏好。
  [OUTPUT]: 排列续读卡片，支持移除记录与恢复阅读。
  [POS]: 首页常用入口下方的本机书库。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import UiIcon from './UiIcon.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import {showMessage} from '../lib/pageMessages.js';
import {computed, ref} from 'vue';
import {preferences, refreshLibrary} from '../lib/appState.js';
import {recentReadingKey, readGalleryLibrary} from '../lib/galleryLibrary.js';
import {localGalleryUrl} from '../lib/parseDetails.js';
import {displayImageUrl} from '../lib/sourceSite.js';
import {progressPrefix} from '../lib/immersiveProgress.js';
const props = defineProps({items:Array});
const all = ref(false);
const sorted = computed(() => [...props.items].sort((a,b) => Number(a.page >= a.total) - Number(b.page >= b.total)));
const confirmation = ref(null);
async function remove(item) {
  const choice = await confirmation.value.ask({
    title: '移除阅读记录？', label: '移除记录',
    description: '同时删除这部画廊的阅读进度。此操作无法撤销，收藏不受影响。',
  });
  if (choice !== 'confirm') return;
  try {
    const next = readGalleryLibrary(localStorage, recentReadingKey).filter(row => row.url !== item.url);
    localStorage.setItem(recentReadingKey, JSON.stringify(next));
    localStorage.removeItem(progressPrefix + new URL(item.url).pathname);
    refreshLibrary();
    showMessage('remove-reading', '已移除阅读记录和进度');
  } catch { showMessage('remove-reading', '无法移除阅读记录，请检查本机存储', 'error'); }
}
</script>
<template>
  <ConfirmDialog ref="confirmation" />
  <section v-if="items.length && !(preferences.privacyMode && preferences.hidePrivateRecent)" class="reading-shelf" aria-label="本机书库">
    <div>继续阅读 <button v-if="items.length > 4" type="button" @click="all = !all">{{ all ? '收起' : '查看全部' }}</button></div>
    <div class="reading-cards">
      <article v-for="item in sorted.slice(0, all ? items.length : 4)" :key="item.url">
        <a :href="localGalleryUrl(item.url) + '&read=1'">
          <img v-if="item.cover" :src="displayImageUrl(item.cover)" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <span><b class="item-title">{{ item.title }}</b><small>第 {{ item.page }} / {{ item.total }} 页</small><progress aria-label="阅读进度" :value="item.page" :max="item.total"/></span>
        </a>
        <button type="button" aria-label="移除阅读记录" @click="remove(item)"><UiIcon name="trash" :size="15"/></button>
      </article>
    </div>
  </section>
</template>
<style scoped>
.reading-shelf { font-size:var(--fs-caption); color:var(--text-secondary); margin:14px 0; }
.reading-cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr)); gap:10px; margin-top:8px; }
article,a { display:flex; gap:10px; min-width:0; align-items:center; }
article { background:var(--paper-1); border-radius:8px; padding:8px; }
a { flex:1; text-decoration:none; color:inherit; }
span { display:grid; gap:4px; min-width:0; flex:1; }
b { white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
img { width:42px; height:58px; object-fit:cover; border-radius:4px; }
progress { height:4px; width:100%; accent-color:var(--interaction); }
button { background:none; color:var(--interaction); border:0; cursor:pointer; padding:6px; }
</style>
