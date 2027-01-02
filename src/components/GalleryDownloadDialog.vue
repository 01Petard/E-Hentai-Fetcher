<!--
  [INPUT]: 复用 ConfirmDialog。使用全站通知。接收画廊详情，使用 galleryDownload 预检首张原图并获取图片。
  [OUTPUT]: 按本次任务确认原图回退策略，展示可最小化的画廊下载进度和质量摘要，用 zip.js 打包并保存图片。
  [POS]: 详情页按需加载的画廊下载弹窗。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import ConfirmDialog from './ConfirmDialog.vue';
import {computed, onUnmounted, ref, watch} from 'vue';
import {parseGalleryDetail, parseImageDetail} from '../lib/parseDetails.js';
import {archiveImageName, collectGalleryImages, downloadGalleryImage, failedPagesText, inspectGalleryImage, selectedRange} from '../lib/galleryDownload.js';
import {clearMessage, showMessage} from '../lib/pageMessages.js';
import UiIcon from './UiIcon.vue';

// zip.js 体积较大，拆出弹窗主包后在打开弹窗和开始下载时按需载入。
let zipModulePromise;
function loadZip() {
  zipModulePromise ||= import('@zip.js/zip.js').catch(failure => {
    zipModulePromise = null;
    throw failure;
  });
  return zipModulePromise;
}

const props = defineProps({fetchSource: {type: Function, required: true}});
const dialog = ref(null);
const confirmation = ref(null);
const minimized = ref(false);
function restore() {
  minimized.value = false;
  dialog.value.showModal();
}
function warnOnLeave(event) {
  if (!active.value) return;
  event.preventDefault();
  event.returnValue = '';
}
window.addEventListener('beforeunload', warnOnLeave);
const gallery = ref(null);
const scope = ref('all');
const startPage = ref('1');
const endPage = ref('1');
const mode = ref('ask');
const phase = ref('idle');
const active = computed(() => ['collecting', 'checking', 'confirm', 'downloading', 'saving', 'ready'].includes(phase.value));
const fallbackReason = ref('');
const rangeError = ref('');
const pages = ref([]);
const usingBlob = ref(false);
const completed = computed(() => pages.value.filter(page => page.status === 'done').length);
const failed = computed(() => pages.value.filter(page => page.status === 'failed'));
const remaining = computed(() => pages.value.length - completed.value - failed.value.length);
const fallbackCount = computed(() => pages.value.filter(page => page.quality === 'preview').length);
let session = null;
let closeAfterCancel = false;

function open(item) {
  if (minimized.value) return restore();
  gallery.value = item;
  scope.value = 'all';
  startPage.value = '1';
  endPage.value = String(item.totalImages);
  mode.value = 'ask';
  phase.value = 'idle';
  rangeError.value = '';
  pages.value = [];
  closeAfterCancel = false;
  usingBlob.value = !window.showSaveFilePicker;
  dialog.value.showModal();
  void loadZip().catch(() => {});
}

function archiveFilename() {
  const id = /\/g\/(\d+)\//.exec(gallery.value.source)?.[1] || 'gallery';
  const title = gallery.value.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 80) || 'gallery';
  return `${title}-${id}.zip`;
}

async function discard() {
  const current = session;
  session = null;
  if (!current) return;
  current.controller.abort();
  if (current.writable) {
    try { await current.writable.abort(); } catch { /* The stream may already be closed. */ }
  }
}

function cancelDownload() {
  clearMessage('gallery-download');
  session?.controller.abort();
  if (phase.value === 'ready') {
    phase.value = 'idle';
    pages.value = [];
    void discard();
  }
}

watch(active, running => {
  if (!running) confirmation.value?.dismiss();
});

function minimize() {
  minimized.value = true;
  dialog.value.close();
}

async function close() {
  if (active.value) {
    const saving = phase.value === 'saving';
    const choice = await confirmation.value.ask({
      title: saving ? '正在保存 ZIP' : '下载任务尚未结束',
      description: saving ? '保存期间可以最小化窗口，完成后会显示通知。' : '最小化后任务会保留。取消下载会丢弃尚未保存的内容，无法撤销。',
      label: saving ? '最小化' : '取消下载', cancelLabel: saving ? '继续等待' : '继续下载',
      alternate: saving ? '' : '最小化', warning: saving,
    });
    if (choice === 'cancel' || !active.value) return;
    if (choice === 'alternate' || saving || phase.value === 'saving') return minimize();
  }
  if (['collecting', 'checking', 'confirm', 'downloading'].includes(phase.value)) {
    closeAfterCancel = true;
    cancelDownload();
    return;
  }
  await discard();
  dialog.value?.close();
}

// 并发下载共用一次确认，取消任务时同时唤醒所有等待中的页面。
function askFallback(number, failedOriginal = false) {
  if (mode.value !== 'ask') return mode.value === 'preferred';
  const current = session;
  const {signal} = current.controller;
  signal.throwIfAborted();
  if (!current.decision) {
    const previous = phase.value;
    fallbackReason.value = failedOriginal ? `第 ${number} 页原图重试后仍下载失败。` : `第 ${number} 页未提供原图。`;
    phase.value = 'confirm';
    current.decision = new Promise(resolve => {
      const cancel = () => resolve(false);
      signal.addEventListener('abort', cancel, {once: true});
      current.choose = choice => {
        signal.removeEventListener('abort', cancel);
        mode.value = choice;
        phase.value = previous;
        resolve(choice === 'preferred');
      };
    });
  }
  return current.decision;
}

async function processPages(targets) {
  const current = session;
  const {BlobReader} = await loadZip();
  let cursor = 0;
  let writeQueue = Promise.resolve();
  const workers = Array.from({length: Math.min(3, targets.length)}, async () => {
    while (cursor < targets.length) {
      if (phase.value === 'confirm') await current.decision;
      if (cursor >= targets.length) break;
      const page = targets[cursor++];
      current.controller.signal.throwIfAborted();
      page.status = 'loading';
      page.error = '';
      page.attempt = '';
      let image;
      try {
        image = await downloadGalleryImage(page, mode.value, {
          askFallback,
          fetchSource: props.fetchSource, parseImageDetail,
          signal: current.controller.signal,
          onAttempt: (stage, attempt) => {
            page.attempt = `${{page: '读取页面', original: '原图', preview: '低保真图'}[stage]}第 ${attempt} 次`;
          },
        });
      } catch (failure) {
        if (current.controller.signal.aborted) throw failure;
        page.detail = null;
        page.status = 'failed';
        page.error = failure.message || '图片下载失败';
        continue;
      }
      writeQueue = writeQueue.then(() => current.writer.add(
        archiveImageName(gallery.value.totalImages, page.number, image.mime),
        new BlobReader(image.blob), {level: 0, signal: current.controller.signal},
      ));
      await writeQueue;
      page.quality = image.quality;
      page.status = 'done';
      page.attempt = '';
    }
  });
  const results = await Promise.allSettled(workers);
  const failedWorker = results.find(result => result.status === 'rejected');
  if (failedWorker) throw failedWorker.reason;
}

async function finish() {
  phase.value = 'saving';
  if (failed.value.length) {
    const {TextReader} = await loadZip();
    await session.writer.add('failed-pages.txt', new TextReader(failedPagesText(failed.value)), {level: 0});
  }
  const blob = await session.writer.close();
  if (session.writable) {
    session = null;
  } else {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = archiveFilename();
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    session = null;
  }
  phase.value = 'done';
  if (failed.value.length) showMessage('gallery-download', `ZIP 已保存，缺失 ${failed.value.length} 页`, 'warning');
  else if (fallbackCount.value) showMessage('gallery-download', `ZIP 已保存，${fallbackCount.value} 页使用低保真图`, 'warning');
  else showMessage('gallery-download', 'ZIP 已保存');
}

async function run(targets) {
  clearMessage('gallery-download');
  phase.value = 'downloading';
  try {
    if (!session.writer) {
      const zip = await loadZip();
      session.writable = await session.handle?.createWritable();
      session.controller.signal.throwIfAborted();
      session.writer = new zip.ZipWriter(session.writable || new zip.BlobWriter('application/zip'), {level: 0});
    }
    await processPages(targets);
    if (failed.value.length) {
      phase.value = 'ready';
      showMessage('gallery-download', `${failed.value.length} 页下载失败，可重试失败页`, 'error');
    } else await finish();
  } catch (failure) {
    if (session?.controller.signal.aborted) {
      phase.value = 'idle';
      pages.value = [];
    } else {
      phase.value = 'error';
      showMessage('gallery-download', failure.message || '画廊下载失败', 'error');
    }
    await discard();
  } finally {
    if (closeAfterCancel && !session) {
      dialog.value?.close();
      closeAfterCancel = false;
    }
  }
}

async function start() {
  if (session || phase.value !== 'idle') return;
  clearMessage('gallery-download');
  rangeError.value = '';
  let range;
  try { range = selectedRange(scope.value, startPage.value, endPage.value, gallery.value.totalImages); }
  catch (failure) { rangeError.value = failure.message; return; }

  phase.value = 'collecting';
  const controller = new AbortController();
  const {signal} = controller;
  session = {controller};
  try {
    // 选择器需要用户手势，等预检通过后才打开写入流。
    session.handle = await window.showSaveFilePicker?.({
      suggestedName: archiveFilename(),
      types: [{description: 'ZIP archive', accept: {'application/zip': ['.zip']}}],
    });
    signal.throwIfAborted();
    const images = await collectGalleryImages(gallery.value, range.start, range.end,
      props.fetchSource, parseGalleryDetail, signal);
    signal.throwIfAborted();
    pages.value = images.map(image => ({...image, status: 'pending', error: '', quality: '', attempt: ''}));
    phase.value = 'checking';
    const first = pages.value[0];
    first.detail = await inspectGalleryImage(first, {fetchSource: props.fetchSource, parseImageDetail, signal});
    signal.throwIfAborted();
    if (!first.detail.original && mode.value === 'ask') {
      await askFallback(first.number);
      signal.throwIfAborted();
    }
    await run(pages.value);
  } catch (failure) {
    const cancelled = signal.aborted || failure.name === 'AbortError';
    phase.value = 'idle';
    minimized.value = false;
    pages.value = [];
    await discard();
    if (!closeAfterCancel && dialog.value && !dialog.value.open) dialog.value.showModal();
    if (!cancelled) showMessage('gallery-download', failure.message || '原图检查失败', 'error');
  } finally {
    if (closeAfterCancel && !session) {
      dialog.value?.close();
      closeAfterCancel = false;
    }
  }
}

function chooseFallback(choice) {
  if (phase.value === 'confirm') session.choose(choice);
}

function retryFailed() {
  if (phase.value !== 'ready' || !session) return;
  void run(failed.value);
}

async function exportPartial() {
  if (phase.value !== 'ready' || !session) return;
  try { await finish(); }
  catch (failure) {
    phase.value = 'error';
    showMessage('gallery-download', failure.message || 'ZIP 保存失败', 'error');
    await discard();
  }
}

onUnmounted(() => { window.removeEventListener('beforeunload',warnOnLeave); session?.controller.abort(); void discard(); });
defineExpose({open});
</script>

<template>
  <ConfirmDialog ref="confirmation" />
  <button v-if="minimized" type="button" class="minimized-download" @click="restore">
    {{ ({collecting:'读取目录',checking:'检查原图',confirm:'等待确认回退',downloading:'正在下载',ready:'有缺页',done:'ZIP 已保存',saving:'正在保存',error:'下载失败'})[phase] }} · {{ completed }}/{{ pages.length }}　展开
    <progress v-if="pages.length" aria-label="下载进度" :max="pages.length" :value="completed"/>
  </button>
  <dialog ref="dialog" class="gallery-download-dialog" aria-labelledby="gallery-download-title" @cancel.prevent="close">
    <header class="gallery-download-heading">
      <div class="gallery-download-heading-text">
        <h2 id="gallery-download-title"><UiIcon name="archive" :size="18"/>画廊下载</h2>
        <p class="gallery-download-gallery" :title="gallery?.title">{{ gallery?.title }}</p>
      </div>
      <button type="button" class="close-button" aria-label="关闭画廊下载" @click="close"><UiIcon name="x" :size="20"/></button>
    </header>
    <div class="gallery-download-content">
      <template v-if="gallery">
        <div class="gallery-download-form">
          <fieldset :disabled="phase !== 'idle'"><legend>下载范围</legend><label><input v-model="scope" type="radio" value="all"/>整本（{{ gallery.totalImages }} 页）</label><label><input v-model="scope" type="radio" value="range"/>指定页码</label><div v-if="scope === 'range'" class="gallery-download-range"><input v-model="startPage" type="number" min="1" :max="gallery.totalImages" aria-label="起始页码"/><span>至</span><input v-model="endPage" type="number" min="1" :max="gallery.totalImages" aria-label="结束页码"/></div></fieldset>
          <fieldset :disabled="phase !== 'idle'"><legend>原图不可用时</legend>
            <label><input v-model="mode" type="radio" value="ask"/>首次询问</label>
            <label><input v-model="mode" type="radio" value="preferred"/>自动使用低保真图</label>
            <label><input v-model="mode" type="radio" value="original"/>仅下载原图</label>
          </fieldset>
        </div>
        <p class="gallery-download-note">仅预检所选范围的第一页，后续逐页优先下载原图。原图缺失或重试失败时，{{ mode === 'ask' ? '首次询问，选择仅对本次下载生效。' : mode === 'preferred' ? '自动使用低保真图。' : '记为缺页，可在下载结束后重试。' }}原图请求可能消耗源站配额。</p>
        <p v-if="usingBlob" class="gallery-download-note">当前浏览器将 ZIP 保存在内存中再下载；大画廊可能因内存不足而失败。</p>
        <p v-if="rangeError" class="gallery-download-error" role="alert">{{ rangeError }}</p>
        <div v-if="phase === 'checking'" class="gallery-download-progress" role="status">
          <span>正在检查第 {{ pages[0].number }} 页的原图链接…</span>
        </div>
        <div v-else-if="phase === 'confirm'" class="gallery-download-note fallback-warning" role="alert">
          <strong>{{ fallbackReason }}</strong>
          <div>本次下载是否允许回退到低保真图？有原图的页面仍会优先下载原图。选择仅下载原图时，不可用的页面将记为缺页。</div>
          <div v-if="completed">已完成 {{ completed }} 页，继续下载会保留这些页面。</div>
        </div>
        <div v-else-if="pages.length" class="gallery-download-progress" role="status">
          <strong>{{ Math.floor(completed * 100 / pages.length) }}%</strong>
          <span>已完成 {{ completed }} / {{ pages.length }} 页</span>
          <span v-if="remaining">剩余 {{ remaining }} 页</span>
          <span v-if="failed.length" class="gallery-download-error">{{ failed.length }} 页失败</span>
          <span v-if="fallbackCount">{{ fallbackCount }} 页使用低保真图</span>
          <progress aria-label="已完成页数" :value="completed" :max="pages.length"/>
        </div>
        <div v-if="phase === 'done' || phase === 'ready'" class="gallery-download-note">
          原图 {{ completed - fallbackCount }} 页 · 低保真图 {{ fallbackCount }} 页 · 缺失 {{ failed.length }} 页
          <details v-if="fallbackCount || failed.length"><summary>查看页码</summary>
            <p v-if="fallbackCount">低保真图 {{ pages.filter(p => p.quality === 'preview').map(p => p.number).join('、') }}</p>
            <p v-if="failed.length">缺页 {{ failed.map(p => p.number).join('、') }}</p>
          </details>
        </div>
        <div v-if="pages.length && !['checking', 'confirm'].includes(phase)" class="gallery-download-list" aria-label="逐页下载状态"><div v-for="page in pages" :key="page.number" :class="{'gallery-download-error': page.status === 'failed'}"><strong>{{ page.number }}</strong><span v-if="page.status === 'done'">{{ page.quality === 'preview' ? '低保真图' : '原图' }}完成</span><span v-else-if="page.status === 'failed'" class="gallery-download-error">{{ page.error }}</span><span v-else-if="page.status === 'loading'">下载中{{ page.attempt ? `（${page.attempt}）` : '' }}</span><span v-else>等待中</span></div></div>
        <div class="gallery-download-actions">
          <button v-if="phase === 'idle'" type="button" class="settings-action-button is-primary" @click="start"><UiIcon name="download" :size="16"/>开始下载</button>
          <span v-else-if="phase === 'collecting'">正在读取目录…</span>
          <span v-else-if="phase === 'saving'">正在保存 ZIP…</span>
          <span v-else-if="phase === 'done'" class="download-complete">ZIP 已保存</span>
          <span v-else-if="phase === 'error'" class="gallery-download-error">下载失败</span>
          <template v-else-if="phase === 'confirm'">
            <button type="button" class="settings-action-button is-primary" @click="chooseFallback('preferred')">允许回退到低保真图</button>
            <button type="button" class="settings-action-button" @click="chooseFallback('original')">仅下载原图</button>
          </template>
          <template v-else-if="phase === 'ready'">
            <button type="button" class="settings-action-button" @click="retryFailed">重试失败页</button>
            <button type="button" class="settings-action-button is-primary" @click="exportPartial">导出缺页 ZIP</button>
          </template>
          <button v-if="['collecting', 'checking', 'confirm', 'downloading', 'ready'].includes(phase)" type="button" class="settings-action-button is-destructive" @click="cancelDownload">取消下载</button>
          <div v-if="active" class="minimize-row">
            <button class="settings-action-button" type="button" data-tip="离开页面会中断下载" @click="minimize">最小化</button>
          </div>
        </div>
      </template>
    </div>
  </dialog>
</template>
<style scoped>
.minimize-row { flex-basis: 100%; }
.download-complete { color: var(--semantic-success-text); }
.fallback-warning { color: var(--semantic-warning-text); background: color-mix(in srgb, var(--semantic-warning) 10%, var(--paper-0)); overflow-wrap: anywhere; }
.minimized-download { position:fixed; left:12px; bottom:74px; padding:12px; background:var(--paper-0); color:var(--interaction); border:1px solid var(--border); box-shadow:0 4px 18px #0002; border-radius:10px; cursor:pointer; z-index:26; }
</style>
