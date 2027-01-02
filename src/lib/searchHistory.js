// [INPUT]: 首页主动提交的搜索地址与站点模式。
// [OUTPUT]: 提供清空确认文案。返回本机最近 30 条查询，按站点和查询条件去重。
// [POS]: 搜索框恢复历史条件，不参与配置迁移。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {siteModes} from './fusionSearch.js';
import {parseSearchHandoff} from './searchHandoff.js';

export const clearHistoryPrompt = {
  title: '清空搜索历史？', description: '删除此浏览器保存的全部搜索记录。此操作无法撤销。', label: '确认清空',
};
export const historyKey = 'gallery-lens.search-history';
export function readSearchHistory(storage) {
  try {
    return JSON.parse((storage || localStorage).getItem(historyKey)).filter(item =>
      siteModes.includes(item?.mode) && parseSearchHandoff(item.url)?.pageIndex === 0).slice(0, 30);
  } catch { return []; }
}
export function addSearchHistory(entries, url, mode) {
  const query = parseSearchHandoff(url);
  if (!query || query.pageIndex !== 0 || !siteModes.includes(mode)) return entries;
  const target = new URL(query.url);
  target.searchParams.sort();
  const key = target.href;
  return [{mode, url: key}, ...entries.filter(item => item.mode !== mode || item.url !== key)].slice(0, 30);
}
