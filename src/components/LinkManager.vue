<!--
  [INPUT]: 快捷导航与我的收藏的编辑草稿、归属配置弹窗与分组显隐状态。
  [OUTPUT]: 快捷导航智能排序偏好、两组手动排序表单，以及新增、删除、保存与分组跳转操作。
  [POS]: 仅用于 SettingsDialog 的「导航与链接」分类。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {nextTick, ref} from 'vue';
import UiIcon from './UiIcon.vue';
import {sourceOrigin} from '../lib/sourceSite.js';
import {preferences} from '../lib/appState.js';

const props = defineProps({
  groups: {type: Array, required: true},
  dialog: Object,
  active: Boolean,
});
const emit = defineEmits(['jump']);

const draggingQuickLink = ref(null);
let quickLinkDraftId = 0;
let favoriteDraftId = 0;
let quickLinkDragPreview = null;
let quickLinkDragStartY = 0;
let quickLinkDragGrabY = 0;
let quickLinkDragHeight = 0;
let quickLinkDragPointerId = null;
let quickLinkDragList = null;
let quickLinkDragItems = null;

function moveItem(items, from, to) {
  if (from === to || from < 0 || to < 0 || to >= items.length) return;
  items.splice(to, 0, items.splice(from, 1)[0]);
}

async function addManagerItem(event, group) {
  const form = event.currentTarget.form;
  const dragId = group.key === 'favorites' ? ++favoriteDraftId : ++quickLinkDraftId;
  group.items.push({[group.nameKey]: '', url: '', dragId});
  await nextTick();
  form.querySelector('.quick-link-editor:last-child .quick-link-name')?.focus();
}

function startItemDrag(event, items, index) {
  if (event.button !== 0 || draggingQuickLink.value || !props.dialog) return;
  const row = event.currentTarget.closest('.quick-link-editor');
  quickLinkDragItems = items;
  quickLinkDragList = row.closest('.quick-link-items');
  draggingQuickLink.value = items[index];
  quickLinkDragPointerId = event.pointerId;
  quickLinkDragStartY = event.clientY;
  const bounds = row.getBoundingClientRect();
  quickLinkDragGrabY = event.clientY - bounds.top;
  quickLinkDragHeight = bounds.height;
  quickLinkDragPreview = row.cloneNode(true);
  const inputs = row.querySelectorAll('input');
  quickLinkDragPreview.querySelectorAll('input').forEach((input, inputIndex) => { input.value = inputs[inputIndex].value; });
  quickLinkDragPreview.classList.remove('is-dragging');
  quickLinkDragPreview.classList.add('quick-link-preview');
  quickLinkDragPreview.inert = true;
  Object.assign(quickLinkDragPreview.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px` });
  props.dialog.appendChild(quickLinkDragPreview);
  props.dialog.setPointerCapture(event.pointerId);
}

function dragItem(event) {
  if (!draggingQuickLink.value || event.pointerId !== quickLinkDragPointerId) return;
  quickLinkDragPreview.style.transform = `translateY(${event.clientY - quickLinkDragStartY}px)`;
  const currentIndex = quickLinkDragItems.indexOf(draggingQuickLink.value);
  const dragCenterY = event.clientY - quickLinkDragGrabY + quickLinkDragHeight / 2 - quickLinkDragList.getBoundingClientRect().top;
  let targetIndex = 0;
  for (const row of quickLinkDragList.children) {
    if (Number(row.dataset.index) !== currentIndex && dragCenterY > row.offsetTop + row.offsetHeight / 2) targetIndex++;
  }
  moveItem(quickLinkDragItems, currentIndex, targetIndex);
}

function stopItemDrag(event) {
  if (event?.pointerId !== undefined && event.pointerId !== quickLinkDragPointerId) return;
  quickLinkDragPreview?.remove();
  quickLinkDragPreview = null;
  draggingQuickLink.value = null;
  quickLinkDragPointerId = null;
  quickLinkDragList = null;
  quickLinkDragItems = null;
}

defineExpose({stopItemDrag, dragItem});
</script>

<template>
  <div v-show="active" class="settings-category">
    <nav class="settings-link-jumps" aria-label="导航与链接分组">
      <button v-for="group in groups" :key="group.key" type="button" @click="emit('jump', group.key)">
        {{ group.label }}<UiIcon name="chevron-down" :size="13" />
      </button>
    </nav>
    <form
      v-for="group in groups" :id="group.formId" :key="group.key"
      class="quick-link-manager" :aria-label="`${group.label}设置`" @submit.prevent="group.save()"
    >
      <div class="quick-link-toolbar">
        <div class="quick-link-title"><h4 :data-setting="group.key" tabindex="-1">{{ group.label }}</h4><span>{{ group.items.length }} 项</span></div>
        <div>
          <button class="settings-action-button" type="button" @click="addManagerItem($event, group)"><UiIcon name="plus" />{{ group.addLabel }}</button>
          <button class="settings-action-button is-primary" type="submit">保存设置</button>
        </div>
      </div>
      <template v-if="group.key === 'quick-links'">
        <div class="feature-switch-setting">
          <label><input v-model="preferences.quickLinkSmartSort" type="checkbox" /> 按更新频率智能调整排序</label>
        </div>
        <p class="quick-link-manager-note">开启后，首页每小时检查一次搜索链接的首屏，近期发布越多越靠前。首次检查建立基准，之后显示新增数，打开后清零。关闭后恢复下方手动顺序。</p>
      </template>
      <p v-if="group.dirty" class="draft-note">有未保存的更改</p>
      <p v-if="group.error" class="form-error" role="alert">{{ group.error }}</p>
      <p v-else-if="group.message" class="settings-message" role="status">{{ group.message }}</p>
      <p class="quick-link-manager-note">{{ group.note }}</p>
      <div class="quick-link-scroll">
        <div v-if="group.items.length" class="link-columns" aria-hidden="true">
          <span>{{ group.fieldLabel }}</span>
          <span>画廊地址</span>
        </div>
        <TransitionGroup name="quick-link" tag="div" class="quick-link-items">
          <div v-for="(item, index) in group.items" :key="item.dragId" class="quick-link-editor" :class="{'is-dragging': draggingQuickLink === item}" :data-index="index">
            <div class="quick-link-row">
              <button
                class="quick-link-drag" type="button" :aria-label="`调整第 ${index + 1} 项位置，上下方向键排序`" title="按住拖动调整顺序"
                @pointerdown.prevent="startItemDrag($event, group.items, index)"
                @keydown.up.prevent="moveItem(group.items, index, index - 1)"
                @keydown.down.prevent="moveItem(group.items, index, index + 1)"
              ><UiIcon name="list" :size="16" /></button>
              <input v-model="item[group.nameKey]" class="quick-link-name" type="text" :aria-label="`第 ${index + 1} 项${group.fieldLabel}`" :title="item[group.nameKey]" :placeholder="group.fieldLabel" />
              <div class="quick-link-url">
                <span class="quick-link-base">{{ group.useSitePrefix ? sourceOrigin(preferences.useEx) : (/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i.exec(item.url)?.[0] || sourceOrigin(preferences.useEx)) }}</span>
                <input
                  class="quick-link-address" type="text"
                  :value="item.url.replace(/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i, '')"
                  :aria-label="`第 ${index + 1} 项地址`" :title="item.url"
                  :placeholder="group.useSitePrefix ? '/?f_search=example' : '/g/123456/abcdef/'"
                  @input="item.url = group.useSitePrefix || /^https?:\/\//i.test($event.target.value) ? $event.target.value : (/^https?:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|$)/i.exec(item.url)?.[0] || sourceOrigin(preferences.useEx)) + $event.target.value"
                />
              </div>
              <button class="quick-link-delete" type="button" :aria-label="`删除第 ${index + 1} 项`" @click="group.items.splice(index, 1)"><UiIcon name="x" :size="16" /></button>
            </div>
          </div>
        </TransitionGroup>
        <p v-if="!group.items.length" class="quick-link-empty">{{ group.empty }}</p>
      </div>
    </form>
  </div>
</template>
