// [INPUT]: 接收源站结果链接和搜索响应。
// [OUTPUT]: 验证订阅、记录查询基准并合并新增画廊。
// [POS]: 浏览器本机订阅收件箱的数据层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {libraryGalleryUrl} from './galleryLibrary.js';
import {firstSearchPage} from './searchResults.js';
import {sourceHosts} from './sourceSite.js';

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

export function addSubscriptions(inbox, values) {
  const urls = new Set(inbox.subscriptions.map(subscription => subscription.url));
  const subscriptions = [...inbox.subscriptions];
  for (const [index, value] of values.entries()) {
    const url = subscriptionUrl(value);
    if (!url) throw new Error(`第 ${index + 1} 个链接无效，请使用源站的图库搜索、标签或上传者结果页。`);
    if (urls.has(url)) continue;
    if (subscriptions.length >= subscriptionLimit) throw new Error(`最多添加 ${subscriptionLimit} 条订阅。`);
    urls.add(url);
    subscriptions.push({url, label: subscriptionLabel(url), paused: false, known: [], checkedAt: null});
  }
  return {...inbox, subscriptions};
}

export async function scanSubscription(url, requestPage, limit = monitorPageLimit) {
  const visited = new Set();
  const galleries = new Map();
  let next = url;
  while (next && visited.size < limit) {
    if (visited.has(next)) throw new Error('源站返回了重复的分页地址。');
    visited.add(next);
    const page = await requestPage(next);
    for (const item of page.items) {
      const source = libraryGalleryUrl(item.url);
      if (!source) continue;
      const path = new URL(source).pathname;
      if (!galleries.has(path)) galleries.set(path, {id: path, title: item.title, url: source});
    }
    next = page.pages.next;
    if (next && subscriptionUrl(next) !== url) throw new Error('源站分页地址改变了订阅条件。');
  }
  return {galleries: [...galleries.values()], limited: Boolean(next)};
}

export function applySubscriptionScans(inbox, scans, now) {
  const entries = new Map(inbox.entries.map(item => [item.id, item]));
  let added = 0;
  const subscriptions = inbox.subscriptions.map(subscription => {
    const scan = scans.get(subscription.url);
    if (!scan || subscription.paused) return subscription;
    const known = new Set(subscription.known);
    for (const item of scan.galleries) {
      if (known.has(item.id)) continue;
      const current = entries.get(item.id);
      if (current && !current.sources.includes(subscription.url)) {
        entries.set(item.id, {...current, sources: [...current.sources, subscription.url]});
      } else if (!current && subscription.checkedAt !== null) {
        entries.set(item.id, {...item, sources: [subscription.url], receivedAt: now, read: false, later: false});
        added++;
      }
      known.add(item.id);
    }
    return {...subscription, checkedAt: now, known: [...known], limited: scan.limited};
  });
  return {inbox: {...inbox, subscriptions, entries: [...entries.values()]}, added};
}
