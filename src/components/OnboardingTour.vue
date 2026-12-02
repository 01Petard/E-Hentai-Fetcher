<!--
  [INPUT]: 使用站点图标，并按步骤查找首页的 data-onboarding 锚点。
  [OUTPUT]: 展示欢迎卡和蒙版引导，并提供进入连接配置的操作。
  [POS]: 首页首次访问和系统配置重看共用的教程窗口。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue';

const emit = defineEmits(['close', 'configure']);
const steps = [
  {anchor: 'connection', title: '先连接源站', description: '在电脑上登录要使用的源站，打开开发者工具的「网络」并刷新，复制该站请求头里的 Cookie 值。选择对应站点，粘贴并保存，Gallery Lens 会验证连接。'},
  {anchor: 'search', title: '搜索你感兴趣的画廊', description: '输入作品名、作者或标签，点击「开始搜索」。输入标签时可以直接点选搜索建议。'},
  {anchor: 'filters', title: '用筛选缩小范围', description: '打开「高级筛选」，可以设定页数、最低评分，或只查看有种子的画廊。设置后再次点击「开始搜索」。'},
  {anchor: 'results', title: '打开并阅读画廊', description: '切换缩略图或列表视图，点击结果标题打开详情。进入「沉浸式浏览」后，电脑用方向键翻页，手机轻点画面两侧。'},
  {anchor: 'shortcuts', title: '下次接着看', description: '点击快速导航末尾的「保存搜索链接」，下次可从这里的快捷导航重开。在结果或详情里点击收藏图标，首页「画廊跟踪」里就能找到。开启「保存浏览进度」后，也能从首页继续阅读。'},
];
const stepIndex = ref(-1);
const step = computed(() => steps[stepIndex.value]);
const dialog = ref(null);
const panel = ref(null);
const heading = ref(null);
const spotlight = ref(null);
const panelPosition = ref(null);
let anchor;
let observer;
let frame;
let originalScroll;
let originalFocus;

function positionTour() {
  const bounds = dialog.value.getBoundingClientRect();
  const {width, height} = panel.value.getBoundingClientRect();
  const margin = 12;
  const gap = 12;
  const padding = 5;
  let target = anchor?.getBoundingClientRect();
  if (target?.height) {
    const above = target.top - bounds.top - padding - gap - margin;
    const below = bounds.bottom - target.bottom - padding - gap - margin;
    if (Math.max(above, below) < height) {
      const scrollRoom = document.scrollingElement.scrollHeight - bounds.height - window.scrollY;
      const canPlaceBelow = below + scrollRoom >= height;
      if (canPlaceBelow || above + window.scrollY >= height) {
        window.scrollBy({top: canPlaceBelow ? height - below : above - height, behavior: 'instant'});
        target = anchor.getBoundingClientRect();
      }
    }
  }
  let x = (bounds.width - width) / 2;
  let y = (bounds.height - height) / 2;

  if (target?.width && target.height) {
    const left = Math.max(2, target.left - bounds.left - padding);
    const top = Math.max(2, target.top - bounds.top - padding);
    const right = Math.min(bounds.width - 2, target.right - bounds.left + padding);
    const bottom = Math.min(bounds.height - 2, target.bottom - bounds.top + padding);
    if (right > left && bottom > top) {
      spotlight.value = {left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`};
      x = (left + right - width) / 2;
      const below = bounds.height - bottom;
      y = below >= height + gap + margin || below > top ? bottom + gap : top - gap - height;
    } else spotlight.value = null;
  } else spotlight.value = null;

  panelPosition.value = {
    left: `${Math.max(margin, Math.min(x, bounds.width - width - margin))}px`,
    top: `${Math.max(margin, Math.min(y, bounds.height - height - margin))}px`,
  };
}

function schedulePosition() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!dialog.value?.open || !step.value) return;
    const rect = anchor?.getBoundingClientRect();
    if (rect && (rect.top < 8 || rect.bottom > dialog.value.clientHeight - 8)) {
      anchor.scrollIntoView({block: 'center', behavior: 'instant'});
    }
    positionTour();
  });
}

function highlightStep() {
  if (anchor) observer.unobserve(anchor);
  anchor = step.value ? document.querySelector(`[data-onboarding="${step.value.anchor}"]`) : null;
  if (anchor) observer.observe(anchor);
  panel.value.scrollTop = 0;
  heading.value.focus({preventScroll: true});
  schedulePosition();
}

function closeTour(action = 'close') {
  dialog.value.close();
  window.scrollTo({...originalScroll, behavior: 'instant'});
  if (originalFocus?.isConnected) originalFocus.focus({preventScroll: true});
  emit(action);
}

onMounted(() => {
  originalScroll = {left: window.scrollX, top: window.scrollY};
  originalFocus = document.activeElement === document.body ? document.querySelector('[data-onboarding="connection"]') : document.activeElement;
  dialog.value.showModal();
  observer = new ResizeObserver(schedulePosition);
  observer.observe(dialog.value);
  observer.observe(panel.value);
  observer.observe(document.getElementById('app'));
  highlightStep();
});

watch(stepIndex, highlightStep, {flush: 'post'});

onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="onboarding-dialog" aria-label="上手教程" @cancel.prevent="closeTour()">
      <div v-if="spotlight" class="onboarding-spotlight" :style="spotlight" aria-hidden="true"></div>
      <div v-else class="onboarding-dim" aria-hidden="true"></div>
      <section ref="panel" class="onboarding-panel" :class="{'onboarding-panel--centered': !panelPosition, 'onboarding-panel--welcome': !step}" :style="panelPosition">
        <p v-if="step" class="onboarding-progress">第 {{ stepIndex + 1 }} 步，共 {{ steps.length }} 步</p>
        <span v-else class="onboarding-welcome-mark" aria-hidden="true"></span>
        <h2 ref="heading" tabindex="-1" aria-describedby="onboarding-description">{{ step?.title ?? '欢迎来到 Gallery Lens' }}</h2>
        <p id="onboarding-description">{{ step?.description ?? '用五步了解如何连接站点、搜索和阅读画廊。' }}</p>
        <div class="onboarding-actions">
          <button v-if="!step" type="button" class="primary-button" @click="stepIndex = 0">开始教程</button>
          <button type="button" class="onboarding-skip" @click="closeTour()">跳过教程</button>
          <button v-if="stepIndex === 0" type="button" class="settings-action-button" @click="closeTour('configure')">去配置连接</button>
          <button v-if="stepIndex > 0" type="button" class="settings-action-button" @click="stepIndex--">上一步</button>
          <button v-if="step && stepIndex < steps.length - 1" type="button" class="primary-button" @click="stepIndex++">下一步</button>
          <button v-if="stepIndex === steps.length - 1" type="button" class="primary-button" @click="closeTour()">完成</button>
        </div>
      </section>
    </dialog>
  </Teleport>
</template>

<style>
html:has(.onboarding-dialog[open]) { overflow: hidden; }

.onboarding-dialog {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: var(--ink-900);
  font-family: var(--font-sans);
}

.onboarding-dialog::backdrop { background: transparent; }

.onboarding-dim {
  position: absolute;
  inset: 0;
  background: var(--gallery-scrim);
}

.onboarding-spotlight {
  position: absolute;
  border: 2px solid var(--focus);
  border-radius: var(--radius-3);
  box-shadow: 0 0 0 150vmax var(--gallery-scrim);
  pointer-events: none;
}

.onboarding-panel {
  position: absolute;
  top: 12px;
  left: 12px;
  width: min(390px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-3);
  background: var(--paper-0);
  box-shadow:  var(--elevation-3);
}

.onboarding-progress { margin: 0 0 var(--space-2); color: var(--curated-accent-text); font-variant-numeric: tabular-nums; font-size: var(--fs-caption); font-weight: var(--weight-medium); }
.onboarding-panel h2 { margin: 0; font-size: var(--fs-section); }
.onboarding-panel h2:focus { outline: none; }
#onboarding-description { margin: var(--space-2) 0 var(--space-4); color: var(--ink-700); font-size: var(--fs-body); line-height: var(--lh-reading); }
.onboarding-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.onboarding-actions button { min-height: 44px; }
.onboarding-actions .primary-button { padding: var(--space-2) var(--space-4); font-size: var(--fs-body); }

.onboarding-skip {
  margin-inline-end: auto;
  padding: var(--space-2) 2px;
  border: 0;
  background: transparent;
  color: var(--ink-700);
  font: inherit;
  font-size: var(--fs-body);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.onboarding-actions button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

.onboarding-panel--centered {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.onboarding-panel--welcome {
  width: min(414px, calc(100% - 24px));
  padding: clamp(var(--space-5), 6vw, var(--space-6));
  text-align: center;
  background: var(--paper-0);
}

.onboarding-welcome-mark {
  display: block;
  width: 64px;
  height: 64px;
  margin: 0 auto var(--space-4);
  background: center / contain no-repeat var(--brand-icon, url('/gallery-lens-gl.svg'));
}

.onboarding-panel--welcome h2 { font-size: var(--fs-page); }
.onboarding-panel--welcome #onboarding-description { color: var(--ink-700); }
.onboarding-panel--welcome .onboarding-actions { display: grid; justify-items: center; gap: var(--space-1); }
.onboarding-panel--welcome .primary-button { width: 100%; justify-content: center; }
.onboarding-panel--welcome .onboarding-skip { margin-inline-end: 0; }

@media (prefers-reduced-motion: no-preference) {
  .onboarding-panel--welcome { animation: onboarding-welcome-in 220ms ease-out both; }
  @keyframes onboarding-welcome-in {
    from { opacity: 0; transform: translate(-50%, calc(-50% + 8px)) scale(.98); }
    to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  }
}
</style>
