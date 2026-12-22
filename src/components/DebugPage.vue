<!--
  [INPUT]: 使用 /fetch、站点偏好和首页画廊解析器。
  [OUTPUT]: 展示请求状态、响应文本和可分页的画廊预览。
  [POS]: /debug 按需挂载，复用全站导航和配置浮层。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {ref, shallowRef} from 'vue';
import SiteHeader from './SiteHeader.vue';
import LoadingIndicator from './LoadingIndicator.vue';
import {openPageSettings} from '../settingsOverlay.js';
import {parseGallery} from '../lib/parseGallery.js';
import {displayImageUrl, sourceUrl} from '../lib/sourceSite.js';
import {readLoadingStyle} from '../lib/loadingStyle.js';

document.title = '响应调试 · Gallery Lens';
const address = ref(sourceUrl('/?f_search=AHY'));
const cookie = ref('');
const extended = ref(true);
const loading = ref(false);
const loadingStyle = ref(readLoadingStyle());
const summary = ref('尚未发送请求');
const output = ref('');
const error = ref('');
const gallery = shallowRef(null);
const thumbnail = ref(false);
const heading = ref(null);
const pages = {first: '首页', prev: '上一页', next: '下一页', last: '末页'};

async function loadPage(target) {
  if (loading.value) return;
  if (target) heading.value.scrollIntoView({block: 'start'});
  const url = sourceUrl(target || address.value.trim());
  if (!url) {
    error.value = '请输入有效的 E-Hentai 或 ExHentai 地址';
    return;
  }
  address.value = url;
  loading.value = true;
  loadingStyle.value = readLoadingStyle();
  error.value = '';
  summary.value = '正在请求…';
  output.value = '';
  gallery.value = null;
  try {
    const response = await fetch('/fetch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url, cookie: cookie.value.trim(), userAgent: navigator.userAgent, extended: extended.value}),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(`代理返回 HTTP ${response.status}，请检查 /fetch 服务`);
    }
    const result = await response.json();
    if (result.error || typeof result.body !== 'string') throw new Error(result.error || '代理响应缺少正文');
    const headers = Object.entries(result.headers || {})
      .filter(([name]) => !/^(set-cookie|cookie|authorization|proxy-authorization)$/i.test(name))
      .map(([name, value]) => `${name}: ${value}`).join('\n');
    summary.value = `HTTP ${result.status} ${result.reason || ''} · ${url}`;
    output.value = `响应头\n${headers || '（无响应头）'}\n\n响应正文（${result.body.length.toLocaleString()} 个字符）\n${result.body}`;
    gallery.value = parseGallery(result.body, url);
  } catch (failure) {
    error.value = failure.message;
    if (!output.value) summary.value = '请求失败';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="app-shell debug-shell">
    <SiteHeader @settings="openPageSettings()" />
    <main class="debug-main">
      <form @submit.prevent="loadPage()">
        <h1>响应调试</h1>
        <label for="debug-url">请求地址</label>
        <div class="request">
          <input id="debug-url" v-model.trim="address" type="url" required />
          <button type="submit" class="primary-button" :disabled="loading">发送 GET</button>
        </div>
        <label for="debug-cookie">Cookie 请求头的值（可选）</label>
        <textarea id="debug-cookie" v-model="cookie" rows="2" spellcheck="false" autocomplete="off"
                  placeholder="留空时优先使用浏览器配置，再使用本地配置。手动输入不会保存。" />
        <label><input v-model="extended" type="checkbox" /> 请求 Extended 布局（仅本次请求设置 sl=dm_2）</label>
        <div role="status"><LoadingIndicator v-if="loading" :variant="loadingStyle" />{{ summary }}</div>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      </form>
      <section>
        <h2>原始响应</h2>
        <pre tabindex="0" aria-label="响应源码">{{ output || '响应信息会显示在这里' }}</pre>
      </section>
      <section>
        <h2 ref="heading">内容展示</h2>
        <div class="toolbar">
          <span>结果总数 {{ gallery?.approximate ? '约' : '' }}{{ gallery?.total?.toLocaleString() ?? '—' }} · 本页 {{ gallery?.items.length ?? 0 }} 条</span>
          <nav class="pagination" aria-label="结果分页">
            <button v-for="(label, key) in pages" :key="key" :disabled="!gallery?.pages[key]" @click="loadPage(gallery.pages[key])">{{ label }}</button>
          </nav>
          <div class="view-switch" role="group" aria-label="内容展示形式">
            <button :aria-pressed="!thumbnail" @click="thumbnail = false">扩展</button>
            <button :aria-pressed="thumbnail" @click="thumbnail = true">缩略图</button>
          </div>
        </div>
        <p v-if="!gallery">请求完成后展示 .itg.glte 表格的内容</p>
        <p v-else-if="gallery.noResults">没有匹配结果</p>
        <p v-else-if="!gallery.hasTable">未找到 .itg.glte 表格，请检查原始响应或勾选 Extended 布局后重试。</p>
        <div v-else class="entries" :class="{tiles: thumbnail}">
          <article v-for="(item, index) in gallery.items" :key="index">
            <a class="cover" :href="item.url || undefined" target="_blank" rel="noopener noreferrer">
              <img v-if="item.image" :src="displayImageUrl(item.image)" loading="lazy" :alt="item.title" />
              <span v-else>无封面</span>
            </a>
            <div>
              <span class="category" :data-category="item.category">{{ item.category }}</span>
              <span v-if="item.ratingPosition" class="rating-stars" role="img" aria-label="站点星级"
                    :style="{backgroundImage: `url(https://ehgt.org/g/${item.ratingSprite})`, backgroundPosition: item.ratingPosition}" />
              <h3><a :href="item.url || undefined" target="_blank" rel="noopener noreferrer">{{ item.title }}</a></h3>
              <div class="meta">
                <time>{{ item.published }}</time>{{ item.pages }}
                <a v-if="item.uploader" :href="item.uploaderUrl || undefined" target="_blank" rel="noopener noreferrer">{{ item.uploader }}</a>
                <a v-if="item.torrentUrl" :href="item.torrentUrl" target="_blank" rel="noopener noreferrer">种子</a>
              </div>
              <template v-if="!thumbnail">
                <p v-for="(group, n) in item.tagGroups" :key="n">{{ group.label }} {{ group.values.map(tag => tag.original).join(' · ') }}</p>
              </template>
            </div>
          </article>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.debug-main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding-block: 16px; overflow-wrap: anywhere; }
form, section { min-width: 0; padding: clamp(12px, 2vw, 24px); background: var(--surface); border-radius: var(--radius-3); }
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
h1, h2, h3, p { margin: 0 0 8px; }
h1, h2 { font-family: var(--font-heading); }
.request, .toolbar, .meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.request input { flex: 1; min-width: 0; }
.request input, textarea, pre { padding: 10px; border: 1px solid var(--border); border-radius: 6px; background: var(--paper-1); color: var(--text-primary); font: inherit; }
textarea { resize: vertical; }
pre { max-height: 40vh; overflow: auto; white-space: pre-wrap; font: var(--fs-caption)/1.6 var(--font-mono); }
.toolbar { justify-content: space-between; }
.pagination { margin: 0; flex-wrap: wrap; }
.view-switch button { font-size: var(--fs-caption); }
.entries { display: grid; gap: 12px; margin-top: 16px; }
article { display: grid; grid-template-columns: min(30%, 145px) minmax(0,1fr); gap: 12px; border-top: 1px solid var(--border); padding-top: 12px; }
.tiles { grid-template-columns: repeat(auto-fill, minmax(min(100%, 165px), 1fr)); }
.tiles article { display: block; }
.cover { display: block; }
.cover img { width: 100%; aspect-ratio: 3/4; object-fit: contain; }
.meta, article p { color: var(--text-secondary); font-size: var(--fs-caption); }
@media (max-width: 480px) {
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pagination { gap: 4px; }
}
</style>
