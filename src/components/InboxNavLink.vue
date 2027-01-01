<!--
  [INPUT]: 读取本机订阅状态与当前页面的返回语义。
  [OUTPUT]: 提供未查看计数，以及保留订阅来源、未查看筛选与滚动位置的返回链接。
  [POS]: 首页、详情和订阅中心共用的入口。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onMounted, onUnmounted, ref} from 'vue';
import {inboxKey, readSubscriptionInbox, subscriptionContext, subscriptionsHref} from '../lib/subscriptionInbox.js';
import UiIcon from './UiIcon.vue';

const props = defineProps({back: Boolean, active: Boolean, unreadCount: Number});
const savedCount = ref(0);
const unread = computed(() => props.unreadCount ?? savedCount.value);
const params = new URLSearchParams(location.search);
const href = computed(() => {
  if (!props.back) return subscriptionsHref();
  const context = subscriptionContext(params);
  const target = new URL(subscriptionsHref(context.get('subscriptionSource'), {scroll: context.get('subscriptionScroll')}),location.origin);
  if (context.has('subscriptionUnread')) target.searchParams.set('resume','1');
  return target.pathname + target.search;
});
const label = computed(() => props.back ? '返回订阅中心' : '订阅中心');

function updateCount(event) {
  if (event?.type === 'storage' && event.key !== inboxKey && event.key !== null) return;
  savedCount.value = readSubscriptionInbox(localStorage).entries.filter(item => !item.read).length;
}

onMounted(() => {
  updateCount();
  window.addEventListener('storage', updateCount);
  window.addEventListener('pageshow', updateCount);
  window.addEventListener(inboxKey, updateCount);
});
onUnmounted(() => {
  window.removeEventListener('storage', updateCount);
  window.removeEventListener('pageshow', updateCount);
  window.removeEventListener(inboxKey, updateCount);
});
</script>

<template>
  <a class="settings-trigger inbox-nav-link" :href="href" :aria-current="active ? 'page' : undefined" :aria-label="unread ? `${label}，${unread} 个未查看` : label">
    <UiIcon :name="back ? 'previous' : 'bookmark'" :size="16" />
    <span>{{ label }}</span>
    <span v-if="unread" class="inbox-nav-count" aria-hidden="true">{{ unread > 99 ? '99+' : unread }}</span>
  </a>
</template>
