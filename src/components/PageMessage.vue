<!--
  [INPUT]: 读取 pageMessages 的全站通知队列和当前模态窗口。
  [OUTPUT]: 在视口顶部居中展示成功、警告和错误通知，并提供可选操作。
  [POS]: 各页面共用的通知出口。原生弹窗打开时将通知放入其交互范围。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {onUnmounted, ref, shallowRef, watch, watchPostEffect} from 'vue';
import {clearMessage, messages} from '../lib/pageMessages.js';
import UiIcon from './UiIcon.vue';

const host = shallowRef(document.body);
const stack = ref(null);
const icons = {success: 'check', warning: 'warning', error: 'alert'};

function updateHost() {
  if (!messages.value.length) {
    host.value = document.body;
    return;
  }
  host.value = document.activeElement?.closest('dialog[open]') || [...document.querySelectorAll('dialog[open]')].at(-1)
    || document.fullscreenElement || document.querySelector('[role="dialog"][aria-modal="true"]') || document.body;
}

function onFullscreenChange() {
  updateHost();
  // 阅读器进入全屏后仍是同一节点，但浏览器把它移到了通知上方。
  if (document.fullscreenElement && stack.value?.matches(':popover-open')) {
    stack.value.hidePopover();
    stack.value.showPopover();
  }
}

watch(messages, updateHost, {immediate: true});
document.addEventListener('close', updateHost, true);
document.addEventListener('fullscreenchange', onFullscreenChange);
onUnmounted(() => {
  document.removeEventListener('close', updateHost, true);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  for (const message of messages.value) clearMessage(message.key);
});

// 使用浏览器顶层，避免配置弹窗的动画和滚动容器裁剪通知。
watchPostEffect(() => {
  if (host.value.isConnected && stack.value) stack.value.showPopover?.();
});
</script>

<template>
  <Teleport :to="host">
    <div v-if="messages.length" ref="stack" class="page-messages" popover="manual">
      <div v-for="message in messages" :key="message.key" class="page-message" :class="message.type" :role="message.type === 'error' ? 'alert' : 'status'">
        <UiIcon :name="icons[message.type]" :size="17" />
        <span>{{ message.text }}</span>
        <button v-if="message.action" type="button" class="page-message-action" @click.stop="clearMessage(message.key); message.action.run()">{{ message.action.label }}</button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.page-messages {
    position: fixed;
    z-index: 10000;
    inset: max(16px, env(safe-area-inset-top)) 12px auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: var(--space-2);
    width: auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
    pointer-events: none;
}
.page-message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    max-width: min(100%, 42rem);
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--border);
    border-left: 3px solid var(--stripe);
    border-radius: var(--radius-3);
    background: var(--surface-glass);
    backdrop-filter: blur(16px);
    color: var(--ink-900);
    font-family: var(--font-sans);
    font-size: var(--fs-body);
    line-height: 1.5;
    overflow-wrap: anywhere;
    animation: gallery-message-in var(--dur-2) var(--ease-out) both;
}
.page-message.success { --stripe: var(--semantic-success); --icon: var(--semantic-success-text); }
.page-message.warning { --stripe: var(--semantic-warning); --icon: var(--semantic-warning-text); }
.page-message.error { --stripe: var(--semantic-error); --icon: var(--text-danger); }
.page-message svg { flex: none; color: var(--icon); }
.page-message-action { pointer-events: auto; min-height: 30px; border: 1px solid var(--border); border-radius: var(--radius-1); background: transparent; color: inherit; padding: 0 var(--space-2); font: inherit; white-space: nowrap; cursor: pointer; }
.page-message-action:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
