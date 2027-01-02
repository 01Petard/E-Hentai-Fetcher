<!--
  [INPUT]: 接收预载开关及向前、向后张数，复用 SettingsSelect。
  [OUTPUT]: 同步方案和张数。一次选择只发出一次 change。
  [POS]: 系统配置和阅读器共享预载规则。由宿主负责保存和刷新缓存。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, ref, useId} from 'vue';
import SettingsSelect from './SettingsSelect.vue';
import UiIcon from './UiIcon.vue';

const enabled = defineModel('enabled', {type: Boolean, required: true});
const after = defineModel('after', {type: Number, required: true});
const before = defineModel('before', {type: Number, required: true});
const emit = defineEmits(['change']);
const id = useId();
const custom = ref(false);
const plans = [
  {value: 'save', label: '节省流量', after: 10, before: 0},
  {value: 'balanced', label: '均衡', after: 20, before: 10},
  {value: 'fast', label: '流畅', after: 40, before: 10},
  {value: 'custom', label: '自定义'},
];
const plan = computed(() => {
  if (!enabled.value) return 'save';
  if (custom.value) return 'custom';
  return plans.find(item => item.value !== 'save' && item.after === after.value && item.before === before.value)?.value || 'custom';
});
const counts = values => values.map(value => ({value, label: value ? value + ' 张' : '关闭'}));
const fields = [
  {key: 'after', label: '向后预载入', count: after, options: counts([10, 20, 40, 60]), hint: '提前加载接下来要阅读的图片。'},
  {key: 'before', label: '向前预载入', count: before, options: counts([0, 5, 10, 20]), hint: '提前加载前面的图片，方便回看。'},
];

function applyPlan(value) {
  custom.value = value === 'custom';
  enabled.value = value !== 'save';
  if (!custom.value) {
    const selected = plans.find(item => item.value === value);
    after.value = selected.after;
    before.value = selected.before;
  }
  emit('change');
}
</script>

<template>
  <div class="preload-settings">
    <label class="preload-toggle"><input v-model="enabled" type="checkbox" role="switch" @change="custom = false; emit('change')"/>启用预载入</label>
    <label :for="id" :id="id + '-label'">预载方案</label>
    <SettingsSelect :id="id" :model-value="plan" :options="plans" @update:model-value="applyPlan"/>
    <template v-for="field in fields" :key="field.key">
      <div class="feature-switch-setting">
        <label :id="id + field.key + '-label'" :for="id + field.key">{{ field.label }}</label>
        <button class="hint-icon" type="button" :aria-label="field.label + '说明'" :data-tip="field.hint"><UiIcon name="info-circle" :size="15"/></button>
      </div>
      <SettingsSelect :id="id + field.key" v-model="field.count.value" :options="field.options" :disabled="!enabled" @change="custom = false; emit('change')"/>
    </template>
  </div>
</template>

<style scoped>
.preload-settings { display: grid; grid-template-columns: minmax(0,1fr) 7.5rem; gap: var(--space-2); align-items: center; font-size: var(--fs-body); }
.preload-toggle { grid-column: 1 / -1; display: flex; align-items: center; gap: var(--space-2); min-height: var(--control-md); }
</style>
