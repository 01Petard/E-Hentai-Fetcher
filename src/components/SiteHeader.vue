<!--
  [INPUT]: 接收主页地址、订阅状态和配置入口事件。
  [OUTPUT]: 提供全站导航与隐私模式键盘快捷键。
  [POS]: 首页、详情、订阅和调试页共用的页眉。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {onMounted,onUnmounted} from 'vue';
import {preferences} from '../lib/appState.js';
function privacyShortcut(event) {
  if (event.altKey && event.code === 'KeyP' && !event.repeat && !event.isComposing && !event.target.closest('input,textarea,select,[contenteditable]')) {
    event.preventDefault();
    preferences.privacyMode = !preferences.privacyMode;
  }
}
onMounted(() => window.addEventListener('keydown',privacyShortcut));
onUnmounted(() => window.removeEventListener('keydown',privacyShortcut));
import InboxNavLink from './InboxNavLink.vue';
import UiIcon from './UiIcon.vue';

defineProps({
  homeUrl: {type: String, default: '/'},
  inboxBack: Boolean,
  inboxActive: Boolean,
  unreadCount: Number,
  onboarding: Boolean,
});
const emit = defineEmits(['home', 'settings']);
</script>

<template>
  <header class="site-header source-navigation-header">
    <a class="brand" :href="homeUrl" aria-label="Gallery Lens，返回主页" @click="emit('home', $event)">
      <span class="brand-mark" aria-hidden="true"></span>
      <div><strong>Gallery Lens</strong><small>在线图库检索</small></div>
    </a>
    <nav class="header-actions" aria-label="页面导航">
      <a :href="homeUrl" @click="emit('home', $event)"><UiIcon name="home" :size="15" /> 主页</a>
      <InboxNavLink :back="inboxBack" :active="inboxActive" :unread-count="unreadCount" />
      <button type="button" class="settings-trigger" :data-onboarding="onboarding ? 'connection' : undefined" @click="emit('settings')"><UiIcon name="settings" :size="16" /> 系统配置</button>
    </nav>
  </header>
</template>

<style scoped>
@media (max-width: 760px) {
  .site-header.source-navigation-header .header-actions {
    justify-content: safe flex-end;
  }
}
</style>
