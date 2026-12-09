<!--
  [INPUT]: 接收页面提供的跳转地址、订阅状态和配置入口事件。
  [OUTPUT]: 按固定顺序提供全站导航，置灰缺少跳转地址的入口。
  [POS]: 首页、详情页和订阅中心共用的页眉。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import InboxNavLink from './InboxNavLink.vue';
import UiIcon from './UiIcon.vue';

defineProps({
  homeUrl: {type: String, default: '/'},
  searchUrl: String,
  sourceUrl: String,
  inboxBack: Boolean,
  inboxActive: Boolean,
  unreadCount: Number,
  onboarding: Boolean,
});
const emit = defineEmits(['home', 'search', 'settings']);
</script>

<template>
  <header class="site-header source-navigation-header">
    <a class="brand" :href="homeUrl" aria-label="Gallery Lens，返回主页" @click="emit('home', $event)">
      <span class="brand-mark" aria-hidden="true"></span>
      <div><strong>Gallery Lens</strong><small>在线图库检索</small></div>
    </a>
    <nav class="header-actions" aria-label="页面导航">
      <a :href="searchUrl" :role="searchUrl ? undefined : 'link'" :aria-disabled="searchUrl ? undefined : 'true'" @click="searchUrl && emit('search', $event)"><UiIcon name="previous" :size="15" /> 返回搜索</a>
      <a :href="sourceUrl" :role="sourceUrl ? undefined : 'link'" :aria-disabled="sourceUrl ? undefined : 'true'" :target="sourceUrl ? '_blank' : undefined" rel="noopener noreferrer"><UiIcon name="external" :size="15" /> 返回源站</a>
      <a :href="homeUrl" @click="emit('home', $event)"><UiIcon name="home" :size="15" /> 主页</a>
      <InboxNavLink :back="inboxBack" :active="inboxActive" :unread-count="unreadCount" />
      <button type="button" class="settings-trigger" :data-onboarding="onboarding ? 'connection' : undefined" @click="emit('settings')"><UiIcon name="settings" :size="16" /> 系统配置</button>
    </nav>
  </header>
</template>

<style scoped>
.site-header .header-actions > a[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;
  background: transparent;
  color: var(--ink-700);
}
@media (max-width: 760px) {
  .site-header.source-navigation-header .header-actions {
    justify-content: safe flex-end;
  }
}
</style>
