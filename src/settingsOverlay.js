// [INPUT]: 接收当前页面发出的打开配置请求。
// [OUTPUT]: 在首次请求时挂载配置中心，并转交请求的设置区。
// [POS]: 详情、订阅和调试页共用的配置入口。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {createApp} from 'vue';
import './styles/style.css';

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
    loading ??= import('./App.vue').then(({default: App}) => {
      const container = document.createElement('div');
      document.body.append(container);
      createApp(App, {settingsOnly: true}).mount(container);
      mounted = true;
      openPageSettings(section);
    }).finally(() => { loading = null; });
  });
}
