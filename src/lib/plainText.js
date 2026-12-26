// [INPUT]: 可能包含 HTML 实体的标签译名或介绍文本。
// [OUTPUT]: 折叠空白后的纯文本，供标签索引与标签详情展示共享。
// [POS]: 全局纯文本工具，供系统配置与搜索结果组件引用。
export function plainText(html) {
  const text = String(html || '');
  if (!/[<&]/.test(text)) return text.replace(/\s+/g, ' ').trim();
  return new DOMParser().parseFromString(text, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
}
