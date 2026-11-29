// [INPUT]: 接收规范化的画廊地址、标题和阅读位置。
// [OUTPUT]: 提供本机收藏与最近阅读记录的读写。
// [POS]: 首页书库、详情和阅读器共用的存储层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {galleryLink} from './parseDetails.js';

export const favoritesKey = 'gallery-lens.favorites';
export const recentReadingKey = 'gallery-lens.recent-reading';

export function libraryGalleryUrl(value) {
  try {
    const url = new URL(value);
    if (!['e-hentai.org', 'exhentai.org'].includes(url.hostname) || !galleryLink(url.href, url.origin)) return '';
    return url.origin + url.pathname.replace(/\/?$/, '/');
  } catch { return ''; }
}

export function readGalleryLibrary(storage, key) {
  try {
    const entries = JSON.parse(storage.getItem(key));
    return Array.isArray(entries) ? entries.filter(entry => typeof entry?.title === 'string' && libraryGalleryUrl(entry.url) === entry.url) : [];
  } catch { return []; }
}

export function toggleGalleryFavorite(storage, item) {
  const url = libraryGalleryUrl(item.source || item.url);
  if (!url) throw new Error('画廊地址无效');
  const entries = readGalleryLibrary(storage, favoritesKey);
  const saved = entries.some(entry => entry.url === url);
  const next = saved ? entries.filter(entry => entry.url !== url) : [{url, title: item.title}, ...entries];
  storage.setItem(favoritesKey, JSON.stringify(next));
  return next;
}

export function recordRecentReading(storage, gallery, page) {
  const url = libraryGalleryUrl(gallery.source);
  if (!url || !Number.isSafeInteger(page) || page < 1 || page > gallery.totalImages) return;
  const entries = readGalleryLibrary(storage, recentReadingKey).filter(entry => entry.url !== url);
  const current = {url, title: gallery.title, page, total: gallery.totalImages};
  storage.setItem(recentReadingKey, JSON.stringify([current, ...entries].slice(0, 8)));
}
