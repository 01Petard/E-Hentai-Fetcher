// [INPUT]: 接收 EH/EX 源页解析结果、融合游标与已展示画廊编号。
// [OUTPUT]: 提供站点模式校验、融合游标编解码、EH 优先的 EX 独占合并与双源分页。
// [POS]: 融合模式搜索聚合层，衔接搜索结果与访问站点偏好。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {firstSearchPage, loadSearchPage} from './searchResults.js';
import {sourceUrl} from './sourceSite.js';

export const siteModes = ['eh', 'ex', 'fusion'];
const cursorPrefix = 'fusion:v1:';

export function normalizeSiteMode(value, useEx = false) {
  return siteModes.includes(value) ? value : (useEx ? 'ex' : 'eh');
}

function encodeBase64Url(text) {
  return typeof btoa === 'function'
    ? btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    : Buffer.from(text).toString('base64url');
}

function decodeBase64Url(text) {
  return typeof atob === 'function'
    ? atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4))
    : Buffer.from(text, 'base64url').toString('utf8');
}

export function isFusionCursor(value) {
  return typeof value === 'string' && value.startsWith(cursorPrefix);
}

export function encodeFusionCursor({eh, ex, ehDone = false, exDone = false}) {
  return cursorPrefix + encodeBase64Url(JSON.stringify({eh, ex, ehDone, exDone}));
}

export function decodeFusionCursor(value) {
  if (!isFusionCursor(value)) return null;
  try {
    const state = JSON.parse(decodeBase64Url(value.slice(cursorPrefix.length)));
    const eh = sourceUrl(state?.eh, false);
    const ex = sourceUrl(state?.ex, true);
    if (!eh || !ex) return null;
    return {eh, ex, ehDone: Boolean(state.ehDone), exDone: Boolean(state.exDone)};
  } catch { return null; }
}

export function createFusionCursor(url) {
  const eh = sourceUrl(url, false);
  const ex = sourceUrl(url, true);
  return eh && ex ? encodeFusionCursor({eh, ex}) : '';
}

export function fusionBaseUrl(value) {
  return decodeFusionCursor(value)?.eh || value;
}

export function firstSearchTarget(url) {
  const state = decodeFusionCursor(url);
  return state ? encodeFusionCursor({...state, eh: firstSearchPage(state.eh), ex: firstSearchPage(state.ex), ehDone: false, exDone: false}) : firstSearchPage(url);
}

export function galleryId(url) {
  const match = /\/g\/(\d+)\//.exec(url || '');
  return match ? Number(match[1]) : null;
}

function normalizeSeen(seen) {
  return new Set(seen.map(id => typeof id === 'number' ? id : galleryId(id)).filter(Boolean));
}

function lastSearchCursor(url) {
  const target = new URL(firstSearchPage(url));
  target.searchParams.set('prev', '1');
  return target.href;
}

/** EH 条目优先，EX 中同编号画廊由 EH 版胜出，仅 EX 收录的画廊补充在末尾。 */
export function mergeFusionItems(ehItems = [], exItems = [], seen = []) {
  const known = normalizeSeen(seen);
  const items = [];
  for (const item of ehItems) {
    const gid = galleryId(item.url);
    if (gid && known.has(gid)) continue;
    if (gid) known.add(gid);
    items.push(item);
  }
  for (const item of exItems) {
    const gid = galleryId(item.url);
    if (gid && known.has(gid)) continue;
    if (gid) known.add(gid);
    items.push({...item, exclusive: true});
  }
  return {items, seen: [...known]};
}

/** 并行推进 EH 与 EX 两侧的游标，并合并为 EH 优先、EX 独占补充的融合页。 */
export async function loadFusionPage({loader, url, size, direction = 'next', force = false, isCurrent = () => true, existing = [], visited = [], seen = []}) {
  const state = decodeFusionCursor(url) || decodeFusionCursor(createFusionCursor(url));
  if (!state) return null;
  const options = {size, direction, force, isCurrent, visited};
  const [ehBatch, exBatch] = await Promise.all([
    state.ehDone ? null : loadSearchPage(loader, state.eh, options),
    state.exDone ? null : loadSearchPage(loader, state.ex, options),
  ]);
  if (!isCurrent()) return null;
  if (!ehBatch && !exBatch) return null;

  const known = normalizeSeen([...existing.map(item => item.url), ...seen]);
  const {items, seen: nextSeen} = mergeFusionItems(ehBatch?.items || [], exBatch?.items || [], [...known]);
  const ehDone = ehBatch ? !ehBatch.pages.next : state.ehDone;
  const exDone = exBatch ? !exBatch.pages.next : state.exDone;
  const hasPrev = Boolean(ehBatch?.pages.prev || exBatch?.pages.prev);
  const hasNext = !(ehDone && exDone);
  const pages = {
    first: hasPrev ? encodeFusionCursor({eh: firstSearchPage(state.eh), ex: firstSearchPage(state.ex)}) : '',
    prev: hasPrev ? encodeFusionCursor({
      eh: ehBatch?.pages.prev || (ehDone ? state.eh : firstSearchPage(state.eh)),
      ex: exBatch?.pages.prev || (exDone ? state.ex : firstSearchPage(state.ex)),
      ehDone: ehBatch ? false : state.ehDone,
      exDone: exBatch ? false : state.exDone,
    }) : '',
    next: hasNext ? encodeFusionCursor({
      eh: ehBatch?.pages.next || state.eh,
      ex: exBatch?.pages.next || state.ex,
      ehDone, exDone,
    }) : '',
    last: hasNext ? encodeFusionCursor({
      eh: ehDone ? state.eh : (ehBatch?.pages.last || lastSearchCursor(state.eh)),
      ex: exDone ? state.ex : (exBatch?.pages.last || lastSearchCursor(state.ex)),
      ehDone, exDone,
    }) : '',
  };
  if (!pages.prev) pages.first = '';
  if (!pages.next) pages.last = '';
  return {
    items,
    pages,
    total: Math.max(ehBatch?.total ?? 0, exBatch?.total ?? 0),
    approximate: Boolean(ehBatch?.approximate || exBatch?.approximate),
    sources: [...(ehBatch?.sources || []), ...(exBatch?.sources || [])],
    seen: nextSeen,
  };
}
