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
.page-messages { position: fixed; z-index: 100; top: 16px; inset-inline: 12px; display: grid; justify-items: center; gap: 8px; pointer-events: none; }
.page-message { display: flex; align-items: center; gap: 8px; max-width: 100%; padding: 10px 14px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); color: var(--text-primary); box-shadow: 0 6px 20px var(--shadow); font-size: 13px; }
.page-message svg { flex: none; color: var(--text-accent); }
.page-message-action { pointer-events: auto; min-height: 30px; border: 0; border-radius: 5px; background: var(--surface-soft); color: var(--text-accent); padding: 3px 9px; font: inherit; white-space: nowrap; cursor: pointer; }
.page-message-action:focus-visible { outline: 2px solid var(--focus); }
.page-message.error svg { color: var(--text-danger); }
</style>
