// [INPUT]: 依赖源站分页链接、逐页查询和会话缓存范围。
// [OUTPUT]: 提供源页缓存、转交原页、按数量聚合和边界游标。
// [POS]: 首页搜索在源站游标与界面分页之间的转换层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {galleryCacheScopeKey} from './galleryDetails.js';

const storageKey = 'gallery-lens.search-results';
const ttl = 2 * 60 * 1000;
const maxPages = 10;

export function firstSearchPage(url) {
  if (!url) return '';
  const target = new URL(url);
  for (const key of ['next', 'prev', 'seek']) target.searchParams.delete(key);
  return target.href;
}

function searchCursor(url, direction, id) {
  if (!id) return '';
  const target = new URL(firstSearchPage(url));
  target.searchParams.set(direction, id);
  return target.href;
}

export async function loadSearchPage(loader, url, {size, direction, force, isCurrent, existing = [], visited = [], sourcePageOnly = false, signal}) {
  const backward = direction === 'prev' || direction === 'last';
  const step = backward ? 'prev' : 'next';
  const sources = [];
  const fetched = new Set(visited);
  const seen = new Set(existing.map(item => item.url).filter(Boolean));
  let cursor = url;
  let items = [];
  let limit = size;
  while (cursor && !fetched.has(cursor)) {
    const {result: page} = await loader.load(cursor, {force, signal});
    if (!isCurrent()) return null;
    sources.push({url: cursor, page});
    fetched.add(cursor);
    if (sources.length === 1 && direction === 'last' && !page.approximate && page.total > 0) {
      limit = page.total % size || size;
    }
    const fresh = page.items.filter(item => {
      if (!item.url) return true;
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    });
    items = backward ? [...fresh, ...items] : [...items, ...fresh];
    if (sourcePageOnly || !fresh.length || items.length >= limit) break;
    cursor = page.pages[step];
  }
  if (!sources.length) return null;

  const start = sources[backward ? sources.length - 1 : 0].page;
  const end = sources[backward ? 0 : sources.length - 1].page;
  const pages = {first: start.pages.first, prev: start.pages.prev, next: end.pages.next, last: end.pages.last};
  if (!sourcePageOnly && items.length > limit) {
    if (backward) {
      items = items.slice(-limit);
      pages.prev = searchCursor(url, 'prev', items[0]?.url?.match(/\/g\/(\d+)\//)?.[1]);
      pages.first ||= firstSearchPage(url);
    } else {
      items = items.slice(0, limit);
      pages.next = searchCursor(url, 'next', items.at(-1)?.url?.match(/\/g\/(\d+)\//)?.[1]);
      pages.last ||= searchCursor(url, 'prev', '1');
    }
  }
  if (fetched.has(pages[step]) || !items.length) pages[step] = '';
  if (!pages.prev) pages.first = '';
  if (!pages.next) pages.last = '';
  return {items, pages, total: sources[0].page.total, approximate: sources[0].page.approximate, sources};
}

export function createSearchResultsLoader({fetchPage, storage, scope, now = Date.now}) {
  const pages = new Map();
  const pending = new Map();
  let activeScope;

  function syncScope() {
    const next = scope();
    if (activeScope === next) return;
    activeScope = next;
    pages.clear();
    pending.clear();
    try {
      const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
      if (saved?.scope === next && Array.isArray(saved.pages)) {
        for (const [url, entry] of saved.pages.slice(-maxPages)) {
          if (entry?.expiresAt > now() && (entry.data?.hasTable || entry.data?.noResults) && Array.isArray(entry.data.items)) pages.set(url, entry);
        }
      }
    } catch { /* Search still works without persistent caching. */ }
  }

  function update(url, data) {
    syncScope();
    const entry = pages.get(url);
    if (!entry || entry.expiresAt <= now()) return;
    pages.delete(url);
    pages.set(url, {...entry, data: JSON.parse(JSON.stringify(data))});
    try { storage?.setItem(storageKey, JSON.stringify({scope: activeScope, pages: [...pages]})); }
    catch { /* Keep the memory cache when storage is full. */ }
  }

  async function load(url, {force = false, signal} = {}) {
    syncScope();
    const cached = pages.get(url);
    if (!force && cached?.expiresAt > now()) return {result: JSON.parse(JSON.stringify(cached.data)), fromCache: true};
    pages.delete(url);
    const requestScope = activeScope;
    if (!pending.has(url)) {
      const request = fetchPage(url, {signal}).then(data => {
        if (requestScope === scope()) {
          pages.set(url, {data, expiresAt: now() + ttl});
          while (pages.size > maxPages) pages.delete(pages.keys().next().value);
          update(url, data);
        }
        return data;
      });
      pending.set(url, request);
      request.finally(() => {if (pending.get(url) === request) pending.delete(url);}).catch(() => {});
    }
    return {result: JSON.parse(JSON.stringify(await pending.get(url))), fromCache: false};
  }

  return {load, update};
}

export function browserSearchResultsLoader(fetchPage) {
  let storage;
  try { storage = sessionStorage; } catch { /* Private browsing may disable storage. */ }
  return createSearchResultsLoader({fetchPage, storage, scope: () => {
    try { return localStorage.getItem(galleryCacheScopeKey) || ''; } catch { return ''; }
  }});
}
