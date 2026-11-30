// [INPUT]: 读取当前浏览器的收藏、订阅及阅读进度，校验导入文件。
// [OUTPUT]: 导出个人数据、预览合并数量并保存合并结果并协调配置写入。
// [POS]: 配置中心的本机个人数据迁移。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {favoritesKey, libraryGalleryUrl, readGalleryLibrary, recentReadingKey} from './galleryLibrary.js';
import {progressPrefix} from './immersiveProgress.js';
import {inboxKey, readSubscriptionInbox, subscriptionLimit, subscriptionUrl} from './subscriptionInbox.js';

const format = 'gallery-lens.personal-data';
const isGalleryId = id => typeof id === 'string' && /^\/g\/\d+\/[a-f0-9]+\/$/i.test(id);
const isPositive = value => Number.isSafeInteger(value) && value > 0;

function invalid() {
  throw new Error('个人数据文件格式无效，请选择 Gallery Lens 导出的个人数据文件。');
}

function list(value, parse) {
  if (!Array.isArray(value)) invalid();
  return value.map(parse);
}

function galleryRecord(value) {
  if (typeof value?.title !== 'string' || typeof value.url !== 'string') invalid();
  const url = libraryGalleryUrl(value.url);
  if (!url) invalid();
  return {url, title: value.title};
}

function identifier(id) {
  if (!isGalleryId(id)) invalid();
  return id;
}

function source(value) {
  const url = typeof value === 'string' && subscriptionUrl(value);
  if (!url) invalid();
  return url;
}

export function normalizePersonalData(value) {
  if (value?.format !== format || value.version !== 1) invalid();
  const favorites = list(value.favorites, galleryRecord);
  const recent = list(value.recent, item => {
    const record = galleryRecord(item);
    if (!isPositive(item.page) || !isPositive(item.total) || item.page > item.total) invalid();
    return {...record, page: item.page, total: item.total};
  });
  const progress = list(value.progress, item => {
    if (!isPositive(item?.page)) invalid();
    return {id: identifier(item.id), page: item.page};
  });
  const subscriptions = list(value.subscriptions, item => {
    if (typeof item?.label !== 'string' || !item.label.trim() || typeof item.paused !== 'boolean' ||
        (item.checkedAt !== null && !isPositive(item.checkedAt))) invalid();
    return {url: source(item.url), label: item.label, paused: item.paused, checkedAt: item.checkedAt,
      known: [...new Set(list(item.known, identifier))], limited: item.limited === true};
  });
  const entries = list(value.entries, item => {
    const record = galleryRecord(item);
    if (!isPositive(item.receivedAt) || typeof item.read !== 'boolean' || typeof item.later !== 'boolean' ||
        new URL(record.url).pathname !== item.id) invalid();
    return {...record, id: identifier(item.id), receivedAt: item.receivedAt, read: item.read, later: item.later,
      sources: [...new Set(list(item.sources, source))]};
  });
  const removedIds = list(value.removedIds, identifier);
  return {format, version: 1, favorites, recent, progress, subscriptions, entries, removedIds};
}

export function readPersonalData(storage) {
  const inbox = readSubscriptionInbox(storage);
  const progress = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(progressPrefix)) continue;
    const id = key.slice(progressPrefix.length);
    const page = Number(storage.getItem(key));
    if (isGalleryId(id) && isPositive(page)) progress.push({id, page});
  }
  return normalizePersonalData({format, version: 1, favorites: readGalleryLibrary(storage, favoritesKey),
    recent: readGalleryLibrary(storage, recentReadingKey), progress, subscriptions: inbox.subscriptions,
    entries: inbox.entries, removedIds: inbox.removedIds ?? []});
}

export function mergePersonalData(current, incoming) {
  const counts = {};
  const merged = {...current};
  const localRemoved = new Set(current.removedIds);
  const incomingRemoved = new Set(incoming.removedIds);
  for (const [key, idField] of [['favorites', 'url'], ['subscriptions', 'url'], ['entries', 'id'], ['progress', 'id'], ['recent', 'url']]) {
    const records = new Map(current[key].map(item => [item[idField], item]));
    let added = 0;
    let duplicate = 0;
    for (const item of incoming[key]) {
      const id = item[idField];
      const existing = records.get(id);
      if (existing || (key === 'entries' && (localRemoved.has(id) || incomingRemoved.has(id)))) {
        duplicate++;
        if (existing && key === 'subscriptions') {
          const checkedAt = Math.max(existing.checkedAt ?? 0, item.checkedAt ?? 0) || null;
          records.set(id, {...existing, known: [...new Set([...existing.known, ...item.known])], checkedAt,
            limited: checkedAt === existing.checkedAt ? existing.limited : item.limited});
        }
        if (existing && key === 'entries') {
          records.set(id, {...existing, sources: [...new Set([...existing.sources, ...item.sources])]});
        }
      } else {
        records.set(id, item);
        added++;
      }
    }
    merged[key] = [...records.values()];
    counts[key] = {added, duplicate};
  }
  merged.entries.sort((a, b) => a.receivedAt - b.receivedAt);
  const keptIds = new Set(merged.entries.map(item => item.id));
  merged.removedIds = [...new Set([...current.removedIds, ...incoming.removedIds])].filter(id => !keptIds.has(id));
  return {merged, counts, overLimit: merged.subscriptions.length > Math.max(subscriptionLimit, current.subscriptions.length)};
}

export function importPersonalData(storage, incoming, persistConfiguration) {
  const save = async () => {
    const {merged, counts, overLimit} = mergePersonalData(readPersonalData(storage), incoming);
    if (overLimit) throw new Error(`合并后订阅将超过 ${subscriptionLimit} 条，请先整理订阅。`);
    const entries = [
      [favoritesKey, JSON.stringify(merged.favorites)],
      [recentReadingKey, JSON.stringify(merged.recent)],
      [inboxKey, JSON.stringify({version: 1, subscriptions: merged.subscriptions, entries: merged.entries, removedIds: merged.removedIds})],
    ];
    for (const item of merged.progress) {
      const key = progressPrefix + item.id;
      if (storage.getItem(key) !== String(item.page)) entries.push([key, String(item.page)]);
    }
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
