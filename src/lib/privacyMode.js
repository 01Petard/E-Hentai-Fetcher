// [INPUT]: 使用浏览器隐私偏好和触屏指针事件。
// [OUTPUT]: 提供隐私状态和按住临时显示图片的交互。
// [POS]: 首页、详情、目录和阅读器共用的隐私逻辑。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {ref} from 'vue';

export function readPrivacyMode() {
  try { return JSON.parse(localStorage.getItem('gallery-lens.preferences'))?.privacyMode === true; }
  catch { return false; }
}

export const privacyMode = ref(readPrivacyMode());

export function enableTouchPrivacy(root) {
  let press;
  let revealed;
  let suppressClickUntil = 0;
  const targetFor = event => event.target.closest?.('img, .detail-sprite-frame, .detail-sprite');

  function clearPress() {
    clearTimeout(press?.timer);
    revealed?.removeAttribute('data-privacy-touch');
    if (revealed) suppressClickUntil = performance.now() + 500;
    revealed = press = null;
  }

  root.addEventListener('pointerdown', event => {
    suppressClickUntil = 0;
    if (!privacyMode.value || event.pointerType !== 'touch' || !event.isPrimary) return;
    clearPress();
    const target = targetFor(event);
    if (!target) return;
    press = {id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      if (!target.isConnected || !privacyMode.value) return;
      revealed = target;
      target.setAttribute('data-privacy-touch', '');
    }, 500)};
  }, true);
  root.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId && Math.hypot(press.x - event.clientX, press.y - event.clientY) > 12) clearPress();
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    root.addEventListener(type, event => { if (press?.id === event.pointerId) clearPress(); }, true);
  }
  root.addEventListener('contextmenu', event => {
    if (press && targetFor(event)) event.preventDefault();
  }, true);
  root.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearPress(); });
  window.addEventListener('blur', clearPress);
}
