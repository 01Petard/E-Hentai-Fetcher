// [INPUT]: 接收当前页面发出的打开配置请求。
// [OUTPUT]: 在首次请求时挂载全局系统配置浮层，并转交请求的设置区。
// [POS]: 详情、订阅和调试页共用的配置入口，不依赖首页编排。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {createApp} from 'vue';

const requestEvent = 'gallery-lens:settings';

export function openPageSettings(section) {
  window.dispatchEvent(new CustomEvent(requestEvent, {detail: section}));
}

export function mountSettingsOverlay() {
  let mounted = false;
  let loading = null;
  let section;

  window.addEventListener(requestEvent, event => {
    if (mounted) return;
    section = event.detail;
    loading ??= import('./components/SettingsDialog.vue').then(({default: SettingsDialog}) => {
      const container = document.createElement('div');
      document.body.append(container);
      createApp(SettingsDialog, {embedded: true, autoOpen: true, section}).mount(container);
      mounted = true;
    }).finally(() => { loading = null; });
  });
}
