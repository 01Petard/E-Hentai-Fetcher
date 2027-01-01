// [INPUT]: 接收规范化的画廊地址、标题、封面和阅读位置。
// [OUTPUT]: 提供本机收藏与最近阅读记录的读写，以及系统配置的手动写入接口。
// [POS]: 首页书库、系统配置、详情和阅读器共用的存储层。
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

/**
 * 覆盖写入收藏列表，供系统配置的手动管理使用。
 * 逐项校验标题与画廊地址，任一项不合法就整体拒绝，避免写入半份数据。
 */
export function saveGalleryFavorites(storage, items) {
  if (!Array.isArray(items)) throw new Error('收藏数据格式无效');
  if (items.length > 500) throw new Error('收藏数量不能超过 500 个');
  const seen = new Set();
  const entries = items.map((item, index) => {
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (!title) throw new Error(`第 ${index + 1} 项需要填写标题`);
    if (title.length > 200) throw new Error(`第 ${index + 1} 项的标题不能超过 200 字`);
    const url = libraryGalleryUrl(typeof item?.url === 'string' ? item.url.trim() : '');
    if (!url) throw new Error(`“${title}”的画廊地址无效`);
    if (seen.has(url)) throw new Error(`“${title}”与前面的收藏地址重复`);
    seen.add(url);
    return {url, title};
  });
  storage.setItem(favoritesKey, JSON.stringify(entries));
  return entries;
}

export function recordRecentReading(storage, gallery, page) {
  const url = libraryGalleryUrl(gallery.source);
  if (!url || !Number.isSafeInteger(page) || page < 1 || page > gallery.totalImages) return;
  const entries = readGalleryLibrary(storage, recentReadingKey).filter(entry => entry.url !== url);
  const current = {url, title: gallery.title, ...(gallery.cover ? {cover: gallery.cover} : {}), page, total: gallery.totalImages};
  storage.setItem(recentReadingKey, JSON.stringify([current, ...entries].slice(0, 8)));
}
