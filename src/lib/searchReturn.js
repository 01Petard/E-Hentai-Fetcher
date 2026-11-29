// [INPUT]: 接收搜索结果快照、会话范围和图库锚点。
// [OUTPUT]: 保存并读取当前标签页的搜索返回位置。
// [POS]: 首页与画廊详情之间的返回状态。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

const storageKey = 'gallery-lens.search-return';

export function saveSearchReturn(storage, snapshot) {
  try {
    storage.removeItem(storageKey);
    storage.setItem(storageKey, JSON.stringify(snapshot));
    return true;
  } catch { return false; }
}

export function readSearchReturn(storage, scope, requestUrl) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey));
    if (saved?.scope === scope && saved.requestUrl === requestUrl && Array.isArray(saved.result?.items)
        && Array.isArray(saved.visited) && saved.result.items.some(item => item.url === saved.anchor)
        && Number.isFinite(saved.offset)) return saved;
  } catch { /* Invalid snapshots fall back to the last search page. */ }
  return null;
}
