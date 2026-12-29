// [INPUT]: 接收 Bridger 传递的完整源站地址与系统筛选默认值。
// [OUTPUT]: 返回搜索地址、原关键词和页面可编辑的筛选状态。
// [POS]: Gallery Lens 首页的扩展转交协议。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {normalizeCategoryMask} from './categoryFilter.js';
import {defaultSearchDisplay} from './configuration.js';
import {sourcePageUrl} from './sourceSite.js';

const cursorKeys = new Set(['next', 'prev', 'seek', 'page']);

export function parseSearchHandoff(value) {
  const source = sourcePageUrl(value);
  if (!source) return null;
  const url = new URL(source);
  if (!/^(?:\/|\/(?:uploader|tag)\/[^/]+\/?)$/.test(url.pathname)) return null;
  url.searchParams.delete('inline_set');
  const params = url.searchParams;
  const filters = {...defaultSearchDisplay.filters};
  for (const [key, fallback] of Object.entries(filters)) {
    if (key === 'advanced') continue;
    const setting = params.get(key);
    filters[key] = typeof fallback === 'boolean' ? ['on', '1', 'true'].includes(setting) : setting ?? fallback;
  }
  filters.advanced = params.has('advsearch') || Object.keys(filters).some(key => key !== 'advanced' && params.has(key));
  const extras = [...params].filter(([key]) => key !== 'f_search' && key !== 'advsearch' && !Object.hasOwn(filters, key) && !cursorKeys.has(key));
  return {url: url.href, pathname: url.pathname, hostname: url.hostname, searchText: params.get('f_search') ?? '', filters, extras,
    categoryMask: normalizeCategoryMask(params.get('f_cats')),
    pageIndex: [...cursorKeys].some(key => params.has(key)) ? null : 0,
    direction: params.has('prev') ? 'prev' : 'next'};
}
