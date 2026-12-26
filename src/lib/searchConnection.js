// [INPUT]: 调用本地搜索代理，并用 parseGallery 解析源站响应。
// [OUTPUT]: 返回搜索结果，或给出连接失败的原因与用户可执行的操作。
// [POS]: 搜索和系统配置使用同一条探测链路。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {parseGallery} from './parseGallery.js';

function connectionError(kind, message, html = '') {
  return Object.assign(new Error(message), {kind, rawResponse: html});
}

export async function requestSearchPage(target, {signal} = {}) {
  let response, data;
  try {
    response = await fetch('/fetch', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url: target, userAgent: navigator.userAgent, extended: true}), signal,
    });
    data = await response.json();
  } catch {
    throw connectionError('network', '无法访问搜索代理，请检查网络或实例服务后重试');
  }
  const html = typeof data?.body === 'string' ? data.body : '';
  if (data?.code === 'COOKIE_REQUIRED') throw connectionError('auth', '请先在系统配置中保存 Cookie');
  if (data?.code === 'EX_SESSION_REJECTED' || [401, 403].includes(data?.status)) {
    throw connectionError('auth', '源站拒绝当前会话，请在源站确认能正常访问，重新登录后更新 Cookie', html);
  }
  if (!response.ok || data?.status !== 200) {
    const status = data?.status || response.status;
    throw connectionError('network', `搜索暂时不可用（HTTP ${status}），请稍后重试`, html);
  }
  const parsed = parseGallery(html, target);
  if (parsed.ban) throw connectionError('ban', parsed.ban, html);
  if (!parsed.hasTable && !parsed.noResults) {
    throw connectionError('format', '源站返回的页面无法识别，请检查源站是否能正常打开搜索页及其 Extended 展示模式', html);
  }
  return parsed;
}
