// [INPUT]: 读取本机收藏、订阅规则和旧版备份。
// [OUTPUT]: 导出主动保存的数据，并合并导入。
// [POS]: 个人配置迁移的数据层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {favoritesKey, libraryGalleryUrl, readGalleryLibrary} from './galleryLibrary.js';
import {inboxKey, readSubscriptionInbox, subscriptionLimit, subscriptionUrl} from './subscriptionInbox.js';

const format = 'gallery-lens.personal-data';

export function normalizePersonalData(value) {
  if (value?.format !== format || value.version !== 1 || !Array.isArray(value.favorites) || !Array.isArray(value.subscriptions)) {
    throw new Error('个人数据文件格式无效。');
  }
  const favorites = value.favorites.map(item => {
    const url = typeof item?.url === 'string' && libraryGalleryUrl(item.url);
    if (!url || typeof item.title !== 'string') throw new Error('收藏数据格式无效。');
    return {url, title: item.title};
  });
  const subscriptions = value.subscriptions.map(item => {
    const url = typeof item?.url === 'string' && subscriptionUrl(item.url);
    if (!url || typeof item.label !== 'string' || !item.label.trim() || typeof item.paused !== 'boolean') {
      throw new Error('订阅规则格式无效。');
    }
    return {url, label: item.label, paused: item.paused};
  });
  return {format, version: 1, favorites, subscriptions};
}

export function readPersonalData(storage) {
  return normalizePersonalData({format, version: 1, favorites: readGalleryLibrary(storage, favoritesKey),
    subscriptions: readSubscriptionInbox(storage).subscriptions});
}

export function mergePersonalData(current, incoming) {
  const counts = {};
  const merged = {...current};
  for (const key of ['favorites', 'subscriptions']) {
    const records = new Map(current[key].map(item => [item.url, item]));
    let added = 0;
    let duplicate = 0;
    for (const item of incoming[key]) {
      if (records.has(item.url)) duplicate++;
      else {
        records.set(item.url, item);
        added++;
      }
    }
    merged[key] = [...records.values()];
    counts[key] = {added, duplicate};
  }
  return {merged, counts, overLimit: merged.subscriptions.length > Math.max(subscriptionLimit, current.subscriptions.length)};
}

export function importPersonalData(storage, incoming, persistConfiguration) {
  const save = async () => {
    const {merged, counts, overLimit} = mergePersonalData(readPersonalData(storage), incoming);
    if (overLimit) throw new Error(`合并后订阅将超过 ${subscriptionLimit} 条，请先整理订阅。`);
    const inbox = readSubscriptionInbox(storage);
    const existingSources = new Map(inbox.subscriptions.map(item => [subscriptionUrl(item.url), item]));
    const subscriptions = merged.subscriptions.map(item => existingSources.get(item.url) ??
      {...item, checkedAt: null, known: [], limited: false});
    const entries = [
      [favoritesKey, JSON.stringify(merged.favorites)],
      [inboxKey, JSON.stringify({...inbox, subscriptions})],
    ];
    const previous = new Map(entries.map(([key]) => [key, storage.getItem(key)]));
    try {
      for (const [key, value] of entries) storage.setItem(key, value);
      if (persistConfiguration) await persistConfiguration();
    } catch (error) {
      for (const [key, value] of previous) {
        try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); }
        catch { /* 保留最初的存储错误。 */ }
      }
      throw error;
    }
    return counts;
  };
  return globalThis.window?.navigator.locks?.request(inboxKey, save) ?? Promise.resolve().then(save);
}
