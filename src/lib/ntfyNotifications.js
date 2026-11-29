// [INPUT]: 接收用户配置的 ntfy 主题、访问令牌和新增条数。
// [OUTPUT]: 向固定的 ntfy.sh 地址发布测试或更新摘要。
// [POS]: 订阅的可选浏览器通知渠道。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

export const ntfyKey = 'gallery-lens.ntfy-notifications';

export function validateNtfySettings(settings) {
  const topic = settings.topic.trim();
  const token = settings.token.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) throw new Error('主题须为 1–64 个字母、数字、下划线或连字符。');
  if (token && !/^tk_[A-Za-z0-9_-]+$/.test(token)) throw new Error('请输入有效的 ntfy 访问令牌。');
  return {topic, token, enabled: settings.enabled === true};
}

export function readNtfySettings(storage) {
  try { return validateNtfySettings(JSON.parse(storage.getItem(ntfyKey))); }
  catch { return {topic: '', token: '', enabled: false}; }
}

export async function publishNtfy(settings, {count, click}, request = fetch) {
  const {topic, token} = validateNtfySettings(settings);
  let response;
  try {
    response = await request(token ? '/api/ntfy-notifications' : 'https://ntfy.sh/', {
      method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(token ? 30000 : 12000),
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})},
      body: JSON.stringify(token ? {topic, count} : {topic, title: 'Gallery Lens', message: count ? `订阅发现 ${count} 个新画廊。` : '订阅测试通知。', click}),
    });
  } catch { throw new Error('无法连接 ntfy，请检查网络后重试。'); }
  if (response.ok) return;
  if ([401, 403].includes(response.status)) throw new Error('ntfy 拒绝发送，请检查主题权限和访问令牌。');
  if (response.status === 429) throw new Error('ntfy 已限流，请稍后重试。');
  throw new Error(`ntfy 发送失败（HTTP ${response.status}）。`);
}
