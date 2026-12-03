<!--
  [INPUT]: 接收画廊目录、图片请求和本机阅读偏好。
  [OUTPUT]: 先显示目录缩略图，再更新阅读图片，提供翻页和进度。
  [POS]: 详情页的沉浸阅读窗口。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref} from 'vue';
import {parseGalleryDetail, parseImageDetail} from '../lib/parseDetails.js';
import {cachedImmersiveImage, cancelPendingImmersiveImages, clearImmersiveCache, getImmersiveCacheStats, immersivePreloadWindow, preloadImmersiveImage, subscribeImmersiveCache} from '../lib/immersiveCache.js';
import {readImmersiveProgress, saveImmersiveProgress} from '../lib/immersiveProgress.js';
import {recordRecentReading} from '../lib/galleryLibrary.js';
import {readLoadingStyle} from '../lib/loadingStyle.js';
import LoadingIndicator from './LoadingIndicator.vue';

const props = defineProps({gallery: {type: Object, required: true}, fetchSource: {type: Function, required: true}});
const emit = defineEmits(['close']);
const dialog = ref(null);
const first = ref(1);
const pages = ref([]);
const pending = ref(false);
const loadingStyle = readLoadingStyle();
const failedPage = ref(null);
const fullscreen = ref(false);
const controlsVisible = ref(true);
const hintVisible = ref(true);
const settingsOpen = ref(false);
const preloadEnabled = ref(true);
const preloadAfterCount = ref(20);
const preloadBeforeCount = ref(10);
const saveProgress = ref(false);
const imageSnap = ref(false);
const cacheStats = ref(getImmersiveCacheStats());
const total = computed(() => props.gallery.totalImages);
const pageCount = computed(() => pages.value.length || 1);
const narrowScreen = window.matchMedia('(max-width: 760px)');
const singlePage = ref(narrowScreen.matches);
const sourcePages = new Map();
const imagePages = new Map();
const backStack = [];
let version = 0;
let previousOverflow = '';
let jumpTimer;
let hintTimer;
let controlsTimer;
let progressDragging = false;
let preloadVersion = 0;
let unsubscribeCache;
let queuedTurns = 0;
let pendingTurn;
const thumbnailObserver = new ResizeObserver(entries => {
  for (const {target, contentRect} of entries) {
    const sprite = target.firstElementChild;
    if (!sprite?.offsetWidth || !sprite.offsetHeight) continue;
    const scale = Math.min(contentRect.width / sprite.offsetWidth, contentRect.height / sprite.offsetHeight);
    sprite.style.transform = `scale(${scale})`;
  }
});
const vFitThumbnail = {
  mounted: element => thumbnailObserver.observe(element),
  unmounted: element => thumbnailObserver.unobserve(element),
};

function sourcePageUrl(index) {
  const url = new URL(props.gallery.source);
  if (index) url.searchParams.set('p', String(index));
  else url.searchParams.delete('p');
  return url.href;
}

async function catalogImageAt(number) {
  if (number > total.value) return null;
  const sourceIndex = Math.floor((number - 1) / props.gallery.sourcePageSize);
  if (!sourcePages.has(sourceIndex)) {
    const known = props.gallery.images.find(image => image.number === number);
    if (!known) {
      const url = sourcePageUrl(sourceIndex);
      sourcePages.set(sourceIndex, props.fetchSource(url).then(html => parseGalleryDetail(html, url).images).catch(failure => {
        sourcePages.delete(sourceIndex);
        throw failure;
      }));
    }
  }
  const image = props.gallery.images.find(item => item.number === number)
      || (await sourcePages.get(sourceIndex)).find(item => item.number === number);
  if (!image) throw new Error(`找不到第 ${number} 页的图片地址`);
  return {...image, width: parseFloat(image.width), height: parseFloat(image.height)};
}

async function imageAt(number) {
  if (imagePages.has(number)) return imagePages.get(number);
  const image = await catalogImageAt(number);
  if (!imagePages.has(number)) {
    imagePages.set(number, props.fetchSource(image.url).then(html => parseImageDetail(html, image.url)).catch(failure => {
      imagePages.delete(number);
      throw failure;
    }));
  }
  return imagePages.get(number);
}

function decodeImage(url) {
  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  image.fetchPriority = 'low';
  image.src = url;
  return image.decode();
}

async function prepareImage(page, number) {
  if (!page.image) throw new Error('源站未返回图片地址');
  const cached = cachedImmersiveImage(number);
  if (cached) {
    try {
      await decodeImage(cached);
      return {...page, displayUrl: cached};
    } catch { /* Try the source preview when the cached file cannot be decoded. */ }
  }
  await decodeImage(page.image);
  return {...page, displayUrl: page.image};
}

async function upgradePage(number, current) {
  try {
    const detail = await imageAt(number);
    if (current !== version) return;
    const {displayUrl} = await prepareImage(detail, number);
    if (current !== version) return;
    const slot = number - first.value;
    if (pages.value[slot]) pages.value[slot] = {...pages.value[slot], displayUrl};
  } catch {
    // 低保真升级失败时保留缩略图，翻页无需等待。
  }
}

function storeProgress() {
  saveImmersiveProgress(props.gallery.source, first.value, saveProgress.value);
  if (saveProgress.value) {
    try { recordRecentReading(localStorage, props.gallery, first.value); }
    catch { /* The existing session progress remains available. */ }
  }
}

async function show(number, navigation = '', retryCompanion = false) {
  const current = ++version;
  preloadVersion++;
  cancelPendingImmersiveImages();
  const target = Math.max(1, Math.min(total.value, number));
  pendingTurn = {number: target, navigation, retryCompanion};
  failedPage.value = null;
  pending.value = true;
  let changed = false;
  try {
    const left = retryCompanion ? pages.value[0] : await catalogImageAt(target);
    const rightNumber = target + 1;
    if (current !== version) return;
    const companion = !singlePage.value && rightNumber <= total.value && !isWide(left)
      ? catalogImageAt(rightNumber).then(page => isWide(page) ? null : page).catch(() => false)
      : null;
    const prepared = [left];
    const right = await companion;
    if (current !== version) return;
    if (right) prepared.push(right);
    if (right === false) {
      imagePages.delete(rightNumber);
      failedPage.value = {page: rightNumber, number: target, navigation: '', retryCompanion: true};
    }
    if (navigation === 'forward') backStack.push(first.value);
    else if (navigation === 'back') backStack.pop();
    else if (navigation === 'jump') backStack.length = 0;
    first.value = target;
    pages.value = prepared;
    prepared.forEach((page, slot) => {
      if (!page.displayUrl) void upgradePage(target + slot, current);
    });
    storeProgress();
    changed = true;
  } catch {
    if (current === version) {
      imagePages.delete(target);
      failedPage.value = {page: target, number: target, navigation, retryCompanion: false};
    }
  } finally {
    if (current === version) {
      pending.value = false;
      pendingTurn = null;
      if (changed && failedPage.value) queuedTurns = 0;
      if (changed && !failedPage.value && !queuedTurns) void warmNearby();
      if (changed && !failedPage.value && queuedTurns) {
        const direction = Math.sign(queuedTurns);
        queuedTurns -= direction;
        await nextTick();
        requestAnimationFrame(() => {
          if (version !== current || pending.value || jumpTimer) return;
          if (direction > 0) nextPage();
          else previousPage();
        });
      } else if (!changed) queuedTurns = 0;
    }
  }
}

function retryPage() {
  const {number, navigation, retryCompanion} = failedPage.value;
  void show(number, navigation, retryCompanion);
}

function onReaderWidthChange(event) {
  singlePage.value = event.matches;
  const turn = pendingTurn || failedPage.value;
  if (turn && !turn.retryCompanion) void show(turn.number, turn.navigation);
  else if (pages.value.length) void show(first.value, '', true);
}

function tapReader(event) {
  if (!singlePage.value || event.detail === 0 || settingsOpen.value) return;
  const {left, width} = event.currentTarget.getBoundingClientRect();
  if (event.clientX < left + width * 0.4) previousPage();
  else if (event.clientX > left + width * 0.6) nextPage();
  else revealControls();
}

async function warmNearby() {
  const current = ++preloadVersion;
  if (!preloadEnabled.value || !pages.value.length) return;
  const {keep, queue} = immersivePreloadWindow(first.value, pages.value.length, total.value, preloadBeforeCount.value, preloadAfterCount.value);
  await nextTick();
  if (current !== preloadVersion) return;
  clearImmersiveCache(keep);
  let next = 0;
  async function worker() {
    while (current === preloadVersion && next < queue.length) {
      const number = queue[next++];
      try {
        const detail = await imageAt(number);
        if (current !== preloadVersion) return;
        await preloadImmersiveImage(number, detail.image, new URL(props.gallery.source).hostname);
      } catch { /* An unavailable preview can still be opened normally. */ }
    }
  }
  void Promise.all([worker(), worker()]);
}

function saveReaderSettings() {
  try {
    const preferences = JSON.parse(localStorage.getItem('gallery-lens.preferences')) || {};
    localStorage.setItem('gallery-lens.preferences', JSON.stringify({...preferences, immersivePreload: preloadEnabled.value, immersivePreloadCount: preloadAfterCount.value, immersivePreloadBeforeCount: preloadBeforeCount.value, immersiveSaveProgress: saveProgress.value, immersiveImageSnap: imageSnap.value}));
  } catch { /* Settings still work for this session. */ }
  if (saveProgress.value && pages.value.length) storeProgress();
  if (preloadEnabled.value) void warmNearby();
  else void clearReaderCache();
}

async function clearReaderCache() {
  const current = ++preloadVersion;
  pages.value = pages.value.map(page => ({...page, displayUrl: page.image}));
  await nextTick();
  if (current === preloadVersion) clearImmersiveCache();
}

function isWide(page) {
  return page.width > 0 && page.height > 0 && page.width / page.height >= 1.2;
}

function nextPage() {
  clearTimeout(jumpTimer);
  jumpTimer = null;
  if (pending.value) { queuedTurns = Math.min(8, queuedTurns + 1); return; }
  if (first.value + pageCount.value > total.value) { queuedTurns = 0; return; }
  show(first.value + pageCount.value, 'forward');
}

function previousPage() {
  clearTimeout(jumpTimer);
  jumpTimer = null;
  if (pending.value) { queuedTurns = Math.max(-8, queuedTurns - 1); return; }
  if (first.value === 1) { queuedTurns = 0; return; }
  show(backStack.at(-1) || Math.max(1, first.value - 1), 'back');
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    if (settingsOpen.value) closeSettings();
    else if (fullscreen.value) void toggleFullscreen();
    else emit('close');
    return;
  }
  if (event.key === 'Tab') {
    const controls = [...dialog.value.querySelectorAll('button:not(:disabled), input')];
    const edge = event.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement === edge || document.activeElement === dialog.value) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
    return;
  }
  if (event.target instanceof Element && event.target.closest('button, input, select, textarea, [contenteditable]')) return;
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    previousPage();
  }
  if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    nextPage();
  }
}

function jump(event) {
  clearTimeout(jumpTimer);
  queuedTurns = 0;
  const number = Number(event.target.value);
  jumpTimer = setTimeout(() => {
    jumpTimer = null;
    show(number, 'jump');
  }, 140);
}

async function toggleFullscreen() {
  if (!dialog.value) return;
  try {
    if (document.fullscreenElement === dialog.value) await document.exitFullscreen();
    else await dialog.value.requestFullscreen?.();
  } catch { /* The reader remains usable when this browser disallows fullscreen. */ }
}

function hideControls() {
  if (progressDragging || settingsOpen.value) return;
  controlsVisible.value = false;
  if (dialog.value?.contains(document.activeElement)) dialog.value.focus();
}

function revealControls() {
  if (!fullscreen.value) return;
  controlsVisible.value = true;
  clearTimeout(controlsTimer);
  controlsTimer = setTimeout(hideControls, 1000);
}

function onProgressPointerDown() {
  progressDragging = true;
  clearTimeout(controlsTimer);
}

function onProgressPointerUp() {
  progressDragging = false;
  revealControls();
}

function closeSettings() {
  settingsOpen.value = false;
  revealControls();
}

function onFullscreenChange() {
  fullscreen.value = Boolean(dialog.value && document.fullscreenElement === dialog.value);
  clearTimeout(controlsTimer);
  controlsVisible.value = !fullscreen.value;
  if (fullscreen.value) hintVisible.value = false;
}

function onPageHide() { clearImmersiveCache(); }

onMounted(async () => {
  try {
    const saved = JSON.parse(localStorage.getItem('gallery-lens.preferences'));
    if (typeof saved?.immersivePreload === 'boolean') preloadEnabled.value = saved.immersivePreload;
    if ([10, 20, 40, 60].includes(Number(saved?.immersivePreloadCount))) preloadAfterCount.value = Number(saved.immersivePreloadCount);
    if ([0, 5, 10, 20].includes(Number(saved?.immersivePreloadBeforeCount))) preloadBeforeCount.value = Number(saved.immersivePreloadBeforeCount);
    if (typeof saved?.immersiveSaveProgress === 'boolean') saveProgress.value = saved.immersiveSaveProgress;
    if (typeof saved?.immersiveImageSnap === 'boolean') imageSnap.value = saved.immersiveImageSnap;
  } catch { /* Use default preload settings. */ }
  unsubscribeCache = subscribeImmersiveCache(stats => { cacheStats.value = stats; });
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  window.addEventListener('keydown', onKeydown, true);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  narrowScreen.addEventListener('change', onReaderWidthChange);
  window.addEventListener('pagehide', onPageHide);
  await nextTick();
  dialog.value?.focus();
  hintTimer = setTimeout(() => {
    hintVisible.value = false;
  }, 3000);
  await show(readImmersiveProgress(props.gallery.source, total.value, saveProgress.value));
});
onBeforeUnmount(() => {
  if (dialog.value && document.fullscreenElement === dialog.value) void toggleFullscreen();
});
onUnmounted(() => {
  version++;
  preloadVersion++;
  thumbnailObserver.disconnect();
  clearImmersiveCache();
  unsubscribeCache?.();
  clearTimeout(jumpTimer);
  clearTimeout(hintTimer);
  clearTimeout(controlsTimer);
  document.body.style.overflow = previousOverflow;
  window.removeEventListener('keydown', onKeydown, true);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  narrowScreen.removeEventListener('change', onReaderWidthChange);
  window.removeEventListener('pagehide', onPageHide);
});
</script>

<template>
  <Teleport to="body">
    <div class="immersive-backdrop" @click.self="emit('close')">
      <section ref="dialog" class="immersive-reader" :class="{'immersive-controls-visible': controlsVisible}" role="dialog" aria-modal="true" aria-label="沉浸式浏览" tabindex="-1"
               @mousemove="revealControls">
        <header class="immersive-header" :inert="fullscreen && !controlsVisible">
          <div class="immersive-actions">
            <button type="button" aria-label="沉浸式浏览配置" @click="settingsOpen = true; controlsVisible = true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-2.8-2.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H2.8v-4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1L7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>
            </button>
            <button type="button" :aria-label="imageSnap ? '关闭图片吸附' : '开启图片吸附'" :aria-pressed="imageSnap" title="图片吸附" @click="imageSnap = !imageSnap; saveReaderSettings()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h6m-3-3 3 3-3 3m15-3h-6m3-3-3 3 3 3"/></svg>
            </button>
            <button type="button" :aria-label="fullscreen ? '退出全屏' : '全屏浏览'" @click="toggleFullscreen">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>
              </svg>
            </button>
            <button type="button" aria-label="关闭沉浸式浏览" @click="emit('close')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 5 19 19M19 5 5 19"/>
              </svg>
            </button>
          </div>
        </header>
        <div class="immersive-stage">
          <button class="immersive-turn" type="button" aria-label="向左翻页" :disabled="first === 1" :inert="fullscreen && !controlsVisible" @click="previousPage"><UiIcon name="previous" :size="24"/></button>
          <div class="immersive-spread" :class="{'immersive-spread-single': pageCount === 1, 'immersive-spread-snapped': imageSnap && pageCount === 2}" @click="tapReader">
            <div v-for="(page, slot) in pages" :key="first + slot" class="immersive-page">
              <img v-if="page.displayUrl" :src="page.displayUrl" :alt="`第 ${first + slot} 页`" referrerpolicy="no-referrer"/>
              <div v-else v-fit-thumbnail class="detail-sprite-frame immersive-thumbnail" role="img" :aria-label="`第 ${first + slot} 页`">
                <div class="detail-sprite" :style="{width: `${page.width}px`, height: `${page.height}px`, backgroundImage: `url('${page.sprite}')`, backgroundPosition: page.position}"></div>
              </div>
              <span class="immersive-page-number">{{ first + slot }} / {{ total }}</span>
            </div>
            <div v-if="pending && !pages.length" class="immersive-page-state" role="status"><LoadingIndicator :variant="loadingStyle" dark/>正在加载…</div>
          </div>
          <button class="immersive-turn" type="button" aria-label="向右翻页" :disabled="first + pageCount > total" :inert="fullscreen && !controlsVisible" @click="nextPage"><UiIcon name="next" :size="24"/></button>
        </div>
        <Transition name="immersive-hint">
          <div v-if="hintVisible" class="immersive-hint" role="status">
            <span v-if="singlePage">轻点左侧或右侧翻页</span><template v-else><span><kbd>←</kbd> 上一页</span><span><kbd>→</kbd> / <kbd>空格</kbd> 下一页</span><span><kbd>Esc</kbd> 关闭</span></template><span>拖动进度条跳转</span></div>
        </Transition>
        <footer class="immersive-footer" :inert="fullscreen && !controlsVisible">
          <p v-if="failedPage" class="immersive-error" role="alert">第 {{ failedPage.page }} 页加载失败
            <button type="button" @click="retryPage">重试</button>
          </p>
          <div class="immersive-progress"><strong>{{ first }} <span>/ {{ total }}</span></strong><input type="range" min="1" :max="total" :value="first"
                                                                                                        :style="{'--progress': `${(first - 1) / Math.max(1, total - 1) * 100}%`}"
                                                                                                        aria-label="跳转到图片页" @input="jump" @pointerdown="onProgressPointerDown"
                                                                                                        @pointerup="onProgressPointerUp" @pointercancel="onProgressPointerUp"/></div>
        </footer>
        <div v-if="settingsOpen" class="immersive-settings-backdrop" @click.self="closeSettings">
          <section class="immersive-settings-panel" role="dialog" aria-modal="true" aria-label="沉浸式浏览配置">
            <div class="immersive-settings-heading"><h2>沉浸式浏览</h2><button type="button" aria-label="关闭配置" @click="closeSettings">×</button></div>
            <label class="immersive-settings-option"><input v-model="saveProgress" type="checkbox" @change="saveReaderSettings"/> 保存浏览进度</label>
            <label class="immersive-settings-option"><input v-model="imageSnap" type="checkbox" @change="saveReaderSettings"/> 图片吸附</label>
            <label class="immersive-settings-option"><input v-model="preloadEnabled" type="checkbox" @change="saveReaderSettings"/> 启用预载入</label>
            <label class="immersive-settings-option" for="reader-preload-count">向后预载入 <select id="reader-preload-count" v-model.number="preloadAfterCount" :disabled="!preloadEnabled" @change="saveReaderSettings"><option v-for="count in [10, 20, 40, 60]" :key="count" :value="count">{{ count }} 张</option></select></label>
            <label class="immersive-settings-option" for="reader-preload-before-count">向前预载入 <select id="reader-preload-before-count" v-model.number="preloadBeforeCount" :disabled="!preloadEnabled" @change="saveReaderSettings"><option v-for="count in [0, 5, 10, 20]" :key="count" :value="count">{{ count ? `${count} 张` : '关闭' }}</option></select></label>
            <div class="immersive-settings-cache"><span>已缓存 {{ cacheStats.ready }} 张<span v-if="cacheStats.loading"> · 加载中 {{ cacheStats.loading }} 张</span></span><button type="button" :disabled="!cacheStats.ready && !cacheStats.loading" @click="clearReaderCache">清理缓存</button></div>
            <p>仅缓存预览图；关闭阅读窗后自动清空。</p>
          </section>
        </div>
      </section>
    </div>
  </Teleport>
</template>
