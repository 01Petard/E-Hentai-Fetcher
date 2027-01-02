// [INPUT]: 接收操作标识、通知文案、类型、时长和可选操作。
// [OUTPUT]: 同一操作只保留最新通知。时长为零时由调用方清除。
// [POS]: 页面和独立配置浮层共享队列，由 PageMessage 统一展示。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {shallowRef} from 'vue';

export const messages = shallowRef([]);
const timers = new Map();

export function clearMessage(key) {
  if (!messages.value.some(message => message.key === key)) return;
  clearTimeout(timers.get(key));
  timers.delete(key);
  messages.value = messages.value.filter(message => message.key !== key);
}

export function showMessage(key, text, type = 'success', duration = 3000, action) {
  clearMessage(key);
  messages.value = [...messages.value, {key, text: String(text ?? '').replace(/。+$/, ''), type, action}];
  if (duration) timers.set(key, setTimeout(() => clearMessage(key), duration));
}
