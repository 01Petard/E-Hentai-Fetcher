// [INPUT]: 接收画廊位置，并通过 galleryLibrary 清除最近阅读记录。
// [OUTPUT]: 提供阅读位置的读取、保存和重置。
// [POS]: 保存阅读器的会话位置和可选的本机进度。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {recentReadingKey} from './galleryLibrary.js';

export const progressPrefix = 'gallery-lens.immersive-progress:';
const currentSession = new Map();

function progressKey(source) {
  return `${progressPrefix}${new URL(source).pathname}`;
}

export function readImmersiveProgress(source, total, persist) {
  const key = progressKey(source);
  let number = currentSession.get(key);
  if (number === undefined && persist) {
    try { number = Number(localStorage.getItem(key)); } catch { /* Continue from the first page when storage is unavailable. */ }
  }
  return Number.isSafeInteger(number) && number >= 1 && number <= total ? number : 1;
}

export function saveImmersiveProgress(source, number, persist) {
  const key = progressKey(source);
  currentSession.set(key, number);
  if (!persist) return;
  try { localStorage.setItem(key, String(number)); } catch { /* The current tab still remembers progress. */ }
}

export function clearImmersiveProgress() {
  currentSession.clear();
  try {
    localStorage.removeItem(recentReadingKey);
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(progressPrefix)) localStorage.removeItem(key);
    }
  } catch { /* Keep the reset usable when storage is unavailable. */ }
}
