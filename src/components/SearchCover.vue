<!--
  [INPUT]: 接收封面地址、替代文字及缩略图背景选项，复用源站图片代理规则。
  [OUTPUT]: 渲染懒加载封面，失败后按指数退避自动重试。
  [POS]: SearchResults 按图片地址挂载，卡片移除时取消待执行的重试。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onBeforeUnmount, ref} from 'vue';
import {displayImageUrl} from '../lib/sourceSite.js';
import UiIcon from './UiIcon.vue';

const props = defineProps({image: String, alt: String, matte: Boolean});
const src = computed(() => displayImageUrl(props.image));
const status = ref('loading');
let attempts = 0;
let timer;

function retry() {
  if (attempts >= 3) {
    status.value = 'failed';
    return;
  }
  status.value = 'waiting';
  // 错开同一批失败的请求，避免网络恢复时集中重试。
  const delay = 1000 * 2 ** attempts + Math.random() * 300;
  attempts++;
  timer = setTimeout(() => { status.value = 'loading'; }, delay);
}
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <template v-if="src && (status === 'loading' || status === 'loaded')">
    <img v-if="matte && status === 'loaded'" class="item-image-matte" :src="src" alt="" aria-hidden="true" decoding="async" />
    <img :src="src" :alt="alt" :loading="attempts ? 'eager' : 'lazy'" decoding="async" @load="status = 'loaded'" @error="retry" />
  </template>
  <span v-else class="missing-image"><UiIcon name="image" :size="24" />
    {{ !src ? '无封面' : status === 'failed' ? '封面加载失败' : '封面加载中…' }}
  </span>
</template>
