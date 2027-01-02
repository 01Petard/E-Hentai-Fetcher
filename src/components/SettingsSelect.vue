<!--
  [INPUT]: 接收配置项的选项列表和当前值。
  [OUTPUT]: 通过下拉列表发出选中的字符串、布尔值或数值。
  [POS]: 全站共用的键盘选择控件。弹层跟随触发按钮，并在视口边缘翻转。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, onMounted, onUnmounted, ref, watch} from 'vue';
import UiIcon from './UiIcon.vue';

const props = defineProps({
  id: {type: String, required: true},
  modelValue: {type: [String, Boolean, Number], required: true},
  options: {type: Array, required: true},
  placeholder: {type: String, default: ''},
  disabled: Boolean,
});
const emit = defineEmits(['update:modelValue', 'change']);
const element = ref(null);
const open = ref(false);
const active = ref(0);
const selected = computed(() => props.options.find(option => option.value === props.modelValue));
const list = ref(null);
let dialog;

function position(event) {
  if (!list.value || event?.target === list.value) return;
  const rect = element.value.getBoundingClientRect();
  if (!rect.width || rect.bottom <= 0 || rect.top >= innerHeight) return close();
  const width = Math.min(Math.max(rect.width, 104), innerWidth - 24);
  const below = innerHeight - rect.bottom - 16;
  const above = rect.top - 16;
  const up = below < Math.min(260, list.value.scrollHeight) && above > below;
  Object.assign(list.value.style, {
    width: width + 'px', left: Math.max(12, Math.min(rect.left, innerWidth - width - 12)) + 'px',
    maxHeight: Math.max(40, Math.min(260, up ? above : below)) + 'px',
    top: up ? 'auto' : rect.bottom + 5 + 'px',
    bottom: up ? innerHeight - rect.top + 5 + 'px' : 'auto',
  });
}

watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  list.value.showPopover?.();
  position();
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  cleanup(() => {
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
  });
}, {flush: 'post'});

watch([() => props.disabled, () => props.options.length], ([disabled, count]) => {
  if (disabled || !count) close();
  else active.value = Math.min(active.value, count - 1);
});

watch([open, active], () => {
  if (!open.value) return;
  const item = list.value?.querySelector('.is-active');
  if (!item) return;
  const menu = list.value;
  if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
  else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight) {
    menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
  }
}, {flush: 'post'});

function close() { open.value = false; }

function toggle() {
  if (props.disabled || !props.options.length) return;
  if (!open.value) active.value = Math.max(0, props.options.findIndex(option => option.value === props.modelValue));
  open.value = !open.value;
}

function choose(value) {
  emit('update:modelValue', value);
  if (value !== props.modelValue) emit('change', value);
  close();
  element.value?.querySelector('button')?.focus();
}

function onKeydown(event) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  if (props.disabled || !props.options.length) return;
  if (event.key === 'Tab') { close(); return; }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Enter' || event.key === ' ') {
    if (open.value && props.options[active.value]) choose(props.options[active.value].value);
    else toggle();
    return;
  }
  if (!open.value) {
    active.value = Math.max(0, props.options.findIndex(option => option.value === props.modelValue));
    open.value = true;
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    active.value = (active.value + (event.key === 'ArrowDown' ? 1 : -1) + props.options.length) % props.options.length;
  }
  if (event.key === 'Home') active.value = 0;
  if (event.key === 'End') active.value = props.options.length - 1;
}

function onOutsideClick(event) {
  if (!element.value?.contains(event.target)) close();
}

onMounted(() => {
  dialog = element.value.closest('dialog');
  dialog?.addEventListener('close', close);
  document.addEventListener('pointerdown', onOutsideClick);
});
onUnmounted(() => {
  dialog?.removeEventListener('close', close);
  document.removeEventListener('pointerdown', onOutsideClick);
});
</script>

<template>
  <div ref="element" class="settings-select" @keydown="onKeydown" @focusout="event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }">
    <button :id="id" class="settings-select-trigger" type="button" role="combobox" :disabled="disabled || !options.length" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="`${id}-options`" :aria-labelledby="`${id}-label ${id}-value`" :aria-activedescendant="open ? `${id}-option-${active}` : undefined" @click="toggle">
      <span :id="`${id}-value`">{{ selected?.label ?? placeholder }}</span><UiIcon class="settings-select-arrow" name="chevron-down" :size="15" />
    </button>
    <div v-if="open" ref="list" popover="manual" :id="`${id}-options`" class="settings-select-options" role="listbox" :aria-labelledby="`${id}-label`">
      <button v-for="(option, index) in options" :id="`${id}-option-${index}`" :key="String(option.value)" class="settings-select-option" :class="{'is-active': active === index}" type="button" role="option" :aria-selected="modelValue === option.value" tabindex="-1" @pointerenter="active = index" @pointerdown.prevent @click="choose(option.value)">
        <span>{{ option.label }}</span><UiIcon v-if="modelValue === option.value" name="check" :size="15" />
      </button>
    </div>
  </div>
</template>
