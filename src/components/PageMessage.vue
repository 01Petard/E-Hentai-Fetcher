<!--
  [INPUT]: 接收短时反馈、消息类型、时长与可选操作。
  [OUTPUT]: 去掉文案结尾句号，在页面上方展示可自动消失的浮动消息。
  [POS]: 页面操作反馈组件。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {onUnmounted, shallowRef} from 'vue';
import UiIcon from './UiIcon.vue';

const messages = shallowRef([]);
const timers = new Map();

function clear(key) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  messages.value = messages.value.filter(message => message.key !== key);
}

function show(key, text, type = 'success', duration = 3000, action) {
  clear(key);
  messages.value = [...messages.value, {key, text: String(text ?? '').replace(/。+$/, ''), type, action}];
  if (duration) timers.set(key, setTimeout(() => clear(key), duration));
}

onUnmounted(() => timers.forEach(timer => clearTimeout(timer)));
defineExpose({show, clear});
</script>

<template>
  <Teleport to="body">
    <div class="page-messages">
      <div v-for="message in messages" :key="message.key" class="page-message" :class="message.type" :role="message.type === 'error' ? 'alert' : 'status'">
        <UiIcon :name="{success: 'check', info: 'info-circle', error: 'alert'}[message.type]" :size="17" />
        <span>{{ message.text }}</span>
        <button v-if="message.action" type="button" class="page-message-action" @click="clear(message.key); message.action.run()">{{ message.action.label }}</button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.page-messages { position: fixed; z-index: 100; top: 16px; inset-inline: 12px; display: grid; justify-items: center; gap: var(--space-2); pointer-events: none; }
.page-message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 100%;
    min-height: 44px;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-left: 3px solid var(--semantic-info);
    border-radius: var(--radius-3);
    background: var(--surface-glass);
    backdrop-filter: blur(16px);
    color: var(--ink-900);
    box-shadow:  var(--elevation-2);
    font-family: var(--font-sans);
    font-size: var(--fs-small);
    animation: gallery-message-in var(--dur-2) var(--ease-out) both;
}
.page-message svg { flex: none; color: var(--semantic-info-text); }
.page-message.success { border-left-color: var(--semantic-success); }
.page-message.success svg { color: var(--semantic-success-text); }
.page-message.error { border-left-color: var(--text-danger); }
.page-message.error svg { color: var(--text-danger); }
.page-message-action { pointer-events: auto; min-height: 30px; border: 0; border-radius: var(--radius-1); background: var(--surface-soft); color: var(--ink-700); padding: var(--space-1) var(--space-2); font: inherit; white-space: nowrap; cursor: pointer; }
.page-message-action:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
