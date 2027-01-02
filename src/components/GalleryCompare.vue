<!--
  [INPUT]: 使用 UiIcon。接收两条画廊地址，读取源站详情与标签。
  [OUTPUT]: 在对话框中比较元数据、画师、作品、角色和其他标签。
  [POS]: 搜索结果的画廊对比视图。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import LoadingIndicator from './LoadingIndicator.vue';
import UiIcon from './UiIcon.vue';
import {onMounted, ref, watch} from 'vue';
import {parseGalleryDetail} from '../lib/parseDetails.js';

const props = defineProps({items: {type: Array, required: true}});
const emit = defineEmits(['close']);
const dialog = ref(null);
onMounted(() => dialog.value.showModal());
const details = ref([]);
const differences = ref(false);
const loading = ref(false);
const error = ref('');
let version = 0;
async function load(items) {
  const request = ++version;
  details.value = [];
  error.value = '';
  if (items.length !== 2) return;
  loading.value = true;
  try {
    const results = await Promise.all(items.map(async item => {
      const response = await fetch('/fetch', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({url: item.url, userAgent: navigator.userAgent, extended: true})});
      const result = await response.json();
      if (!response.ok || result.status !== 200) throw new Error('画廊详情加载失败，请检查连接后重试');
      return parseGalleryDetail(result.body, item.url);
    }));
    if (request === version) details.value = results;
  } catch (failure) {
    if (request === version) error.value = failure.message;
  } finally {
    if (request === version) loading.value = false;
  }
}
watch(() => props.items, load, {immediate: true});

function values(detail, group) {
  return detail.tags.filter(item => group === '其他标签' ? !['artist', 'parody', 'character'].includes(item.label.toLowerCase()) : item.label.toLowerCase() === group)
    .flatMap(item => item.values.map(tag => ({name: tag.name, key: `${item.label.toLowerCase()}:${tag.name.toLowerCase()}`})));
}
function isShared(tag, group, index) {
  return values(details.value[1 - index], group).some(other => other.key === tag.key);
}

function attributes(item) {
  return [item.totalImages, item.rating, ...['Posted','File Size'].map(name => item.metadata.find(row => row.label === name)?.value)];
}
function shown(detail, group, index) {
  return values(detail, group).filter(tag => !differences.value || !isShared(tag,group,index));
}
</script>

<template>
  <dialog ref="dialog" class="settings-dialog compare-dialog" aria-labelledby="compare-title" @cancel.prevent="emit('close')">
    <div class="dialog-heading"><h2 id="compare-title">画廊对比</h2><button type="button" class="close-button" aria-label="关闭对比" @click="emit('close')"><UiIcon name="x" :size="20"/></button></div>
    <div v-if="loading" class="ui-loading" role="status"><LoadingIndicator/>正在加载画廊详情…</div>
    <div v-else-if="error" class="ui-state" role="alert"><UiIcon name="alert" :size="24"/><strong>无法加载对比</strong><p>{{ error }}</p><button type="button" class="settings-action-button" @click="load(items)">重试</button></div>
    <div v-else-if="details.length === 2" class="compare-table" role="table" aria-label="画廊标签对比">
      <label><input type="checkbox" v-model="differences"/> 仅看差异</label>
      <div role="row"><strong role="columnheader">画廊</strong><strong v-for="(detail, index) in details" :key="index" role="columnheader">{{ detail.title }}</strong></div>
      <template v-for="(name,i) in ['页数','评分','发布时间','文件大小']" :key="name">
        <div v-if="!differences || attributes(details[0])[i] !== attributes(details[1])[i]" role="row"><strong>{{ name }}</strong><span v-for="(detail,j) in details" :key="j">{{ attributes(detail)[i] || '—' }}</span></div>
      </template>
      <div v-for="[key, label] in [['artist', '画师'], ['parody', '作品'], ['character', '角色'], ['其他标签', '其他标签']]" :key="key" role="row">
        <strong role="rowheader">{{ label }}</strong><span v-for="(detail, index) in details" :key="index" role="cell"><template v-if="shown(detail, key, index).length"><span v-for="(tag, tagIndex) in shown(detail, key, index)" :key="tag.key"><mark v-if="!isShared(tag, key, index)">{{ tag.name }}</mark><template v-else>{{ tag.name }}</template>{{ tagIndex < shown(detail, key, index).length - 1 ? '、' : '' }}</span></template><template v-else>无</template></span>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.compare-dialog { position: fixed; inset: 0; z-index: 1000; width: min(900px, 90vw); max-height: 85vh; overflow: auto; }
.compare-dialog > p { padding: 1rem; }
.compare-table { padding: 1rem; }
mark { background: Highlight; color: HighlightText; border-radius: 4px; padding: 1px 3px; font-weight: bold; }
.compare-table > div { display: grid; grid-template-columns: 80px repeat(2, minmax(0, 1fr)); gap: 1rem; padding: .8rem 0; border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
</style>
