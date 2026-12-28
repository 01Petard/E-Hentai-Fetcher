// [INPUT]: 接收 EH/EX 源页解析结果、融合游标与已展示画廊编号。
// [OUTPUT]: 提供站点模式校验、融合游标编解码、EH 优先的 EX 独占合并、渐进式双源加载与单侧失败回退。
// [POS]: 融合模式搜索聚合层，首页与调试页共用。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {firstSearchPage, loadSearchPage} from './searchResults.js';
import {sourceUrl} from './sourceSite.js';

export const siteModes = ['eh', 'ex', 'fusion'];
export const siteModeLabels = {eh: 'EH', ex: 'EX', fusion: '融合'};
export const siteLabels = {eh: 'E-Hentai', ex: 'ExHentai'};
export const fusionSides = ['eh', 'ex'];
export const fusionSideTimeout = 15000;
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

/** 合并 EH/EX 两侧解析结果，统一去重、总数、状态与两侧下一页/末页游标。 */
export function mergeFusionSides({eh = null, ex = null, existing = [], seen = []}) {
  const known = normalizeSeen([...existing.map(item => item.url), ...seen]);
  const {items, seen: nextSeen} = mergeFusionItems(eh?.items || [], ex?.items || [], [...known]);
  const sides = [eh, ex].filter(Boolean);
  return {
    items,
    seen: nextSeen,
    total: Math.max(eh?.total ?? 0, ex?.total ?? 0),
    approximate: Boolean(eh?.approximate || ex?.approximate),
    sources: [...(eh?.sources || []), ...(ex?.sources || [])],
    hasTable: sides.some(side => side.hasTable),
    noResults: items.length === 0 && sides.some(side => side.noResults || (side.hasTable && !side.items.length)),
    ban: items.length === 0 ? [...new Set(sides.map(side => side.ban).filter(Boolean))].join('；') : '',
    next: {eh: eh?.pages?.next || '', ex: ex?.pages?.next || ''},
    last: {eh: eh?.pages?.last || '', ex: ex?.pages?.last || ''},
  };
}

/** 并行请求 EH/EX，任一侧完成即回调；单侧超时或失败不会阻塞另一侧。 */
export async function runFusionSides({targets, loadSide, onSide, timeout = fusionSideTimeout, isCurrent = () => true}) {
  const outcomes = {};
  const sites = fusionSides.filter(site => targets[site]);
  await Promise.all(sites.map(async site => {
    const controller = new AbortController();
    const started = Date.now();
    let timer;
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('请求超时，已跳过该站点'));
      }, timeout);
    });
    try {
      const value = await Promise.race([loadSide(site, targets[site], {signal: controller.signal}), expired]);
      if (!isCurrent()) return;
      outcomes[site] = {status: 'fulfilled', value, duration: Date.now() - started};
    } catch (error) {
      if (!isCurrent()) return;
      outcomes[site] = {status: controller.signal.aborted ? 'timeout' : 'rejected', error, duration: Date.now() - started};
    } finally {
      clearTimeout(timer);
    }
    onSide?.({site, url: targets[site], ...outcomes[site], outcomes: {...outcomes}, pending: sites.filter(key => !outcomes[key])});
  }));
  const failures = sites.filter(site => outcomes[site]?.status !== 'fulfilled')
    .map(site => `${siteLabels[site]}：${outcomes[site]?.error?.message || '请求失败'}`);
  return {outcomes, sites, failures, pending: sites.filter(site => !outcomes[site])};
}

function buildFusionCursorPages(state, {ehBatch, exBatch, ehDone, exDone}) {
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
  return pages;
}

/** 渐进式推进 EH 与 EX 游标：先到的一侧通过 onProgress 立即展示，全部完成后再合并定稿。 */
export async function loadFusionPage({loader, url, size, direction = 'next', force = false, isCurrent = () => true, existing = [], visited = [], seen = [], onProgress, timeout = fusionSideTimeout}) {
  const state = decodeFusionCursor(url) || decodeFusionCursor(createFusionCursor(url));
  if (!state) return null;
  const options = {size, direction, force, isCurrent, visited};
  const targets = {
    eh: state.ehDone ? '' : state.eh,
    ex: state.exDone ? '' : state.ex,
  };
  const compose = (settled, {fallback = false} = {}) => {
    const ehBatch = settled.eh?.status === 'fulfilled' ? settled.eh.value : null;
    const exBatch = settled.ex?.status === 'fulfilled' ? settled.ex.value : null;
    if (!ehBatch && !exBatch) return null;
    const merged = mergeFusionSides({eh: ehBatch, ex: exBatch, existing, seen});
    const ehDone = ehBatch ? !ehBatch.pages.next : state.ehDone;
    const exDone = exBatch ? !exBatch.pages.next : state.exDone;
    const failures = fusionSides.filter(site => settled[site] && settled[site].status !== 'fulfilled')
      .map(site => `${siteLabels[site]}：${settled[site].error?.message || '请求失败'}`);
    const batch = {
      items: merged.items,
      pages: buildFusionCursorPages(state, {ehBatch, exBatch, ehDone, exDone}),
      total: merged.total,
      approximate: merged.approximate,
      sources: merged.sources,
      seen: merged.seen,
      failures,
      errorKind: fusionSides.map(site => settled[site]?.error).find(error => error?.kind) || '',
    };
    // 任一侧失败/超时即回退到存活侧的单站结果，后续翻页不再请求失效站点。
    if (fallback && failures.length === 1) {
      const failedSite = fusionSides.find(site => settled[site] && settled[site].status !== 'fulfilled');
      const fallbackSite = failedSite === 'eh' ? 'ex' : 'eh';
      const survivor = fallbackSite === 'eh' ? ehBatch : exBatch;
      if (survivor) {
        return {
          ...batch,
          pages: survivor.pages,
          fallback: true,
          fallbackSite,
          fallbackFrom: failedSite,
          fallbackReason: failures[0],
          fallbackUrl: survivor.sources[0]?.url || '',
        };
      }
    }
    return batch;
  };
  const {outcomes, failures} = await runFusionSides({
    targets,
    timeout,
    isCurrent,
    loadSide: (site, target, {signal}) => loadSearchPage(loader, target, {...options, signal}),
    onSide: ({site, outcomes: settled, pending}) => {
      const partial = compose(settled);
      if (partial && pending.length && isCurrent()) onProgress?.({...partial, arrived: site, pending});
    },
  });
  if (!isCurrent()) return null;
  const final = compose(outcomes, {fallback: true});
  if (final) return final;
  const error = new Error(failures.join('；') || '融合搜索请求失败');
  error.kind = fusionSides.map(site => outcomes[site]?.error?.kind).find(Boolean) || '';
  throw error;
}
