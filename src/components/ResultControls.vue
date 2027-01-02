<!--
  [INPUT]: 接收分页可用性、当前视图和页码插槽。
  [OUTPUT]: 发出翻页和视图切换事件。
  [POS]: 首页与调试台共享结果操作。数据请求由各页负责。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import UiIcon from './UiIcon.vue';

defineProps({label: String, view: String, available: {type: Function, required: true}});
defineEmits(['navigate', 'update:view']);

const paginationOptions = [
  {key: 'first', label: '首页', icon: 'first'},
  {key: 'prev', label: '上一页', icon: 'previous'},
  {key: 'next', label: '下一页', icon: 'next'},
  {key: 'last', label: '末页', icon: 'last'},
];
const viewOptions = [
  {value: 'thumbnail', label: '缩略图', icon: 'grid', size: 16, ariaLabel: '缩略图模式'},
  {value: 'waterfall', label: '瀑布流', icon: 'columns', size: 17, ariaLabel: '瀑布流模式'},
  {value: 'expanded', label: '扩展', icon: 'list', size: 17, ariaLabel: '扩展模式'},
  {value: 'minimal', label: '最小化', icon: 'rows', size: 16, ariaLabel: '最小化模式'},
];
</script>

<template>
  <nav class="pagination" :aria-label="label">
    <template v-for="page in paginationOptions" :key="page.key">
      <slot v-if="page.key === 'next'"/>
      <button type="button" :disabled="!available(page.key)" :aria-label="page.label" @click="$emit('navigate', page.key)">
        <UiIcon :name="page.icon" :size="15"/>
      </button>
    </template>
  </nav>
  <div class="view-switch" :data-view="view" role="group" aria-label="展示形式">
    <button v-for="option in viewOptions" :key="option.value" type="button" :aria-pressed="view === option.value"
            :aria-label="option.ariaLabel" :data-tip="option.ariaLabel" @click="$emit('update:view', option.value)">
      <UiIcon :name="option.icon" :size="option.size"/> <span>{{ option.label }}</span>
    </button>
  </div>
</template>
