// [INPUT]: 接收源站地址与浏览器的站点偏好。
// [OUTPUT]: 校验源站地址，保留明确指定的域名或按站点模式切换。
// [POS]: 搜索、详情和媒体请求的站点地址规则。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

export const sourceHosts = ['e-hentai.org', 'exhentai.org'];

export function sourceOrigin(useEx = false) {
  return useEx ? 'https://exhentai.org' : 'https://e-hentai.org';
}

export function readExEnabled() {
  try {
    const saved = JSON.parse(localStorage.getItem('gallery-lens.preferences'));
    return saved?.siteMode ? saved.siteMode === 'ex' : saved?.useEx === true;
  } catch { return false; }
}

export function sourceUrl(value, useEx = readExEnabled(), base = sourceOrigin(useEx)) {
  if (!value) return '';
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || !sourceHosts.includes(url.hostname) ||
        (url.port && url.port !== '443') || url.username || url.password || url.hash) return '';
    url.hostname = useEx ? 'exhentai.org' : 'e-hentai.org';
    return url.href;
  } catch { return ''; }
}

export function sourcePageUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    return sourceUrl(url.href, url.hostname === 'exhentai.org');
  } catch { return ''; }
}

export function displayImageUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 's.exhentai.org'
      ? `/api/ex-cover?url=${encodeURIComponent(url.href)}` : value;
  } catch { return ''; }
}
