// [INPUT]: 接收关键词、首页筛选、画廊分类位掩码和源站额外查询参数。
// [OUTPUT]: 构造可发送给所选源站的搜索地址。
// [POS]: 首页搜索表单的查询编码与校验。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {normalizeCategoryMask} from './categoryFilter.js';
import {sourceOrigin} from './sourceSite.js';

const flags = ['f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft'];
function encodeSearch(value) {
  return encodeURIComponent(value).replace(/%20/g, '+').replace(/%3A/gi, ':');
}

export function buildSearchUrl(term, options, useEx = false, extraParameters = []) {
  const extras = extraParameters.filter(([key]) => key !== 'f_cats');
  const categoryMask = normalizeCategoryMask(options.f_cats === undefined
    ? extraParameters.find(([key]) => key === 'f_cats')?.[1]
    : options.f_cats);
  if (!term.trim() && !extras.length && !categoryMask) throw new Error('请输入搜索内容');
  const params = term.trim() ? [`f_search=${encodeSearch(term)}`] : [];
  if (categoryMask) params.push(`f_cats=${categoryMask}`);
  if (options.advanced) {
    const min = options.f_spf.trim();
    const max = options.f_spt.trim();
    for (const value of [min, max]) {
      if (value && (!/^\d{1,4}$/.test(value) || Number(value) < 1)) {
        throw new Error('页数须为 1 至 9999 的整数');
      }
    }
    if (min && max) {
      const low = Number(min);
      const high = Number(max);
      if (high - low < 20 || low / high > 0.8) {
        throw new Error('页数范围需相差至少 20，且最小值不超过最大值的 80%');
      }
    }
    for (const key of flags.slice(0, 2)) if (options[key]) params.push(`${key}=on`);
    if (min) params.push(`f_spf=${Number(min)}`);
    if (max) params.push(`f_spt=${Number(max)}`);
    if (['2', '3', '4', '5'].includes(options.f_srdd)) params.push(`f_srdd=${options.f_srdd}`);
    for (const key of flags.slice(2)) if (options[key]) params.push(`${key}=on`);
    params.push('advsearch=1');
  }
  if (extras.length) params.push(new URLSearchParams(extras).toString());
  return `${sourceOrigin(useEx)}/?${params.join('&')}`;
}
