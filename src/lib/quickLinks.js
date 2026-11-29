// [INPUT]: 读取系统配置与部署提供的快捷导航。
// [OUTPUT]: 返回经过源站地址校验和排序的快捷链接。
// [POS]: 首页、配置中心和订阅共用的快捷导航数据源。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {sourceHosts, sourceOrigin} from './sourceSite.js';

export const quickLinksStorageKey = 'gallery-lens.quick-links';
export const serverQuickLinks = import.meta.env.VITE_SERVER_QUICK_LINKS === '1';

function normalizeQuickLink(item) {
  const label = typeof item?.label === 'string' ? item.label.trim() : '';
  const address = typeof item?.url === 'string' ? item.url.trim() : '';
  if (!label || !address) throw new Error('每个快捷链接都需要名称和地址');
  let url;
  try { url = /^(?:\/(?!\/)|\?)/.test(address) ? new URL(address, sourceOrigin()) : new URL(address); } catch { throw new Error(`“${label}”的地址无效`); }
  if (url.protocol !== 'https:' || !sourceHosts.includes(url.hostname) || url.username || url.password || url.hash || (url.port && url.port !== '443')) {
    throw new Error(`“${label}”请填写路径和查询参数，或 E-Hentai / ExHentai 的 HTTPS 完整地址`);
  }
  return { label, url: url.pathname + url.search };
}

export function normalizeQuickLinks(items, useSortOrder = false) {
  const links = items.map((item, index) => {
    const link = normalizeQuickLink(item);
    if (item.sortOrder !== undefined && (!Number.isSafeInteger(item.sortOrder) || item.sortOrder < 1)) {
      throw new Error(`“${link.label}”的排序值无效`);
    }
    return { ...link, sortOrder: useSortOrder ? item.sortOrder ?? index + 1 : index + 1 };
  });
  if (useSortOrder) links.sort((a, b) => a.sortOrder - b.sortOrder);
  return links.map((link, index) => ({ ...link, sortOrder: index + 1 }));
}

export async function readQuickLinks() {
  if (!serverQuickLinks) {
    const links = JSON.parse(localStorage.getItem(quickLinksStorageKey));
    return Array.isArray(links) ? normalizeQuickLinks(links, true) : [];
  }
  const response = await fetch('/api/quick-links');
  if (!response.ok) throw new Error('快捷导航加载失败');
  const {links} = await response.json();
  return Array.isArray(links) ? normalizeQuickLinks(links, true) : [];
}
