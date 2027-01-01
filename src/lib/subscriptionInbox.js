// [INPUT]: 接收源站结果链接和搜索响应。
// [OUTPUT]: 验证订阅，保留封面摘要及最新发布时间，并生成带来源、滚动位置和未查看筛选的返回地址。
// [POS]: 浏览器本机订阅的数据层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {libraryGalleryUrl} from './galleryLibrary.js';
import {firstSearchPage} from './searchResults.js';
import {sourceHosts} from './sourceSite.js';

export const subscriptionsPath = '/subscriptions';
export const inboxKey = 'gallery-lens.subscription-inbox';
export const subscriptionLimit = 30;
export const monitorPageLimit = 5;

export function subscriptionUrl(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !sourceHosts.includes(url.hostname) || url.port || url.username || url.password || url.hash ||
        !/^(?:\/|\/(?:uploader|tag)\/[^/]+\/?)$/.test(url.pathname)) return '';
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/$/, '');
    const query = new URL(firstSearchPage(url));
    query.searchParams.delete('inline_set');
    query.searchParams.delete('page');
    query.searchParams.sort();
    return query.href;
  } catch { return ''; }
}

export function subscriptionLabel(value) {
  const url = new URL(value);
  return url.searchParams.get('f_search')?.trim() || (url.pathname === '/' ? '图库搜索' : url.pathname.split('/').at(-1));
}

export function readSubscriptionInbox(storage) {
  try {
    const saved = JSON.parse(storage.getItem(inboxKey));
    if (saved?.version === 1 && Array.isArray(saved.subscriptions) && Array.isArray(saved.entries)) return saved;
  } catch { /* A new inbox can still be displayed. */ }
  return {version: 1, subscriptions: [], entries: []};
}

// 读取和写入在同一把锁内，避免不同标签页覆盖刷新或已读变更。
export function updateSubscriptionInbox(update) {
  const save = () => {
    const next = update(readSubscriptionInbox(localStorage));
    if (next) {
      localStorage.setItem(inboxKey, JSON.stringify(next));
      window.dispatchEvent(new Event(inboxKey));
    }
    return next;
  };
  return navigator.locks?.request(inboxKey, save) ?? Promise.resolve().then(save);
}

export function subscriptionsHref(source, {scroll} = {}) {
  const params = new URLSearchParams();
  if (source) params.set('source', source);
  if (scroll > 0) params.set('scroll', String(scroll));
  return subscriptionsPath + (params.size ? `?${params}` : '');
}

export function subscriptionContext(params) {
  const context = new URLSearchParams({from: 'subscriptions'});
  for (const key of ['subscriptionSource', 'subscriptionScroll', 'subscriptionUnread']) {
    if (params.has(key)) context.set(key, params.get(key));
  }
  return context;
}

export function addSubscriptions(inbox, values) {
  const urls = new Set(inbox.subscriptions.map(subscription => subscriptionUrl(subscription.url)));
  const subscriptions = [...inbox.subscriptions];
  for (const [index, value] of values.entries()) {
    const url = subscriptionUrl(typeof value === 'string' ? value : value.url);
    if (!url) throw new Error(`第 ${index + 1} 个链接无效，请使用源站的图库搜索、标签或上传者结果页`);
    if (urls.has(url)) continue;
    if (subscriptions.length >= subscriptionLimit) throw new Error(`最多添加 ${subscriptionLimit} 条订阅`);
    urls.add(url);
    subscriptions.push({url, label: typeof value === 'string' ? subscriptionLabel(url) : value.label || subscriptionLabel(url), paused: false, known: [], checkedAt: null});
  }
  return {...inbox, subscriptions};
}

export async function scanSubscription(url, requestPage, limit = monitorPageLimit) {
  const visited = new Set();
  const galleries = new Map();
  const criteria = subscriptionUrl(url);
  let next = criteria || url;
  let latestPublished = '';
  while (next && visited.size < limit) {
    if (visited.has(next)) throw new Error('源站返回了重复的分页地址');
    visited.add(next);
    const page = await requestPage(next);
    for (const item of page.items) {
      const source = libraryGalleryUrl(item.url);
      if (!source) continue;
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(item.published) && item.published > latestPublished) {
        latestPublished = item.published;
      }
      const path = new URL(source).pathname;
      if (!galleries.has(path)) {
        const tags = (item.tagGroups || []).flatMap(group => group.values.map(tag => tag.original).filter(Boolean));
        galleries.set(path, {
          id: path, title: item.title, url: source,
          ...(tags.length ? {tags} : {}),
          ...(item.image ? {image: item.image} : {}),
          ...(item.category ? {category: item.category} : {}),
          ...(item.pages ? {pages: item.pages} : {}),
        });
      }
    }
    next = page.pages.next;
    if (next && subscriptionUrl(next) !== criteria) throw new Error('源站分页地址改变了订阅条件');
  }
  return {galleries: [...galleries.values()], limited: Boolean(next), latestPublished};
}

export function removeSubscriptionEntries(inbox, id = null) {
  const removed = new Set(inbox.removedIds);
  const entries = inbox.entries.filter(item => {
    if (id !== null && item.id !== id) return true;
    removed.add(item.id);
    return false;
  });
  return {...inbox, entries, removedIds: [...removed]};
}

export function restoreSubscriptionEntry(inbox, entry, index) {
  if (!inbox.removedIds?.includes(entry.id) || inbox.entries.some(item => item.id === entry.id)) return inbox;
  const entries = [...inbox.entries];
  entries.splice(index, 0, entry);
  return {...inbox, entries, removedIds: inbox.removedIds.filter(id => id !== entry.id)};
}

export function applySubscriptionScans(inbox, scans, now) {
  const entries = new Map(inbox.entries.map(item => [item.id, item]));
  const removed = new Set(inbox.removedIds);
  let added = 0;
  const subscriptions = inbox.subscriptions.map(subscription => {
    const scan = scans.get(subscription.url);
    if (!scan || subscription.paused) return subscription;
    const known = new Set(subscription.known);
    for (const item of scan.galleries) {
      if (known.has(item.id) || removed.has(item.id)) continue;
      const current = entries.get(item.id);
      if (current && !current.sources.includes(subscription.url)) {
        entries.set(item.id, {...current, sources: [...current.sources, subscription.url]});
      } else if (!current && subscription.checkedAt !== null) {
        entries.set(item.id, {...item, sources: [subscription.url], receivedAt: now, read: false});
        added++;
      }
      known.add(item.id);
    }
    return {...subscription, checkedAt: now, known: [...known], limited: scan.limited, latestPublished: scan.latestPublished};
  });
  // 已记录的画廊也可在有命中的刷新中补齐来源、标签和封面摘要。
  for (const subscription of subscriptions) {
    const scan = scans.get(subscription.url);
    if (!scan || subscription.paused) continue;
    for (const item of scan.galleries) {
      const current = entries.get(item.id);
      if (current) {
        const sources = current.sources.includes(subscription.url) ? current.sources : [...current.sources, subscription.url];
        const tags = item.tags?.length ? [...new Set([...(current.tags || []), ...item.tags])] : current.tags;
        entries.set(item.id, {
          ...current, sources, ...(tags ? {tags} : {}),
          ...(!current.image && item.image ? {image: item.image} : {}),
          ...(!current.category && item.category ? {category: item.category} : {}),
          ...(!current.pages && item.pages ? {pages: item.pages} : {}),
        });
      }
    }
  }
  return {inbox: {...inbox, subscriptions, entries: [...entries.values()]}, added};
}
