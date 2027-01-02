<!--
  [INPUT]: 接收当前站点模式。读取 fusionSearch 的站点列表和名称。
  [OUTPUT]: 发出用户选择的站点模式。
  [POS]: 首页、调试台和配置浮层共享站点切换。宿主决定何时请求数据。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {siteLabels, siteModeLabels, siteModes} from '../lib/fusionSearch.js';

defineProps({modelValue: {type: String, required: true}});
defineEmits(['update:modelValue']);
</script>

<template>
  <div class="site-choice" role="group" aria-label="访问站点">
    <button v-for="mode in siteModes" :key="mode" type="button" :aria-pressed="modelValue === mode"
            :data-tip="siteLabels[mode] || '融合 EH 与 EX'" @click="$emit('update:modelValue', mode)">
      {{ siteModeLabels[mode] }}
    </button>
  </div>
</template>
