// [INPUT]: 首屏遮罩元素与页面中陆续插入的图片。
// [OUTPUT]: 结束载入遮罩，并用 data-loaded 标记已加载图片以触发模糊渐晰。
// [POS]: main.js 在挂载前后调用的动效辅助模块，不参与业务逻辑。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

const loadedAttribute = 'data-loaded';
const bootFadeDuration = 620;

// 图片解码完成、加载失败或本身是内联占位时都应结束模糊，避免出现永久失焦的图片。
function settle(image) {
  if (image instanceof HTMLImageElement && !image.hasAttribute(loadedAttribute)) image.setAttribute(loadedAttribute, '');
}

function settleSubtree(node) {
  if (!(node instanceof Element)) return;
  if (node instanceof HTMLImageElement) {
    if (node.complete) settle(node);
    return;
  }
  for (const image of node.querySelectorAll('img:not([data-loaded])')) {
    if (image.complete) settle(image);
  }
}

export function startImageReveal() {
  document.addEventListener('load', event => settle(event.target), true);
  document.addEventListener('error', event => settle(event.target), true);
  settleSubtree(document.body);
  // 缓存命中的图片插入 DOM 时不再触发 load，观察新增节点补齐标记。
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) settleSubtree(node);
  }).observe(document.body, {childList: true, subtree: true});
}

// 首屏遮罩只在解析和打包耗时明显时才值得停留；秒开时直接移除，避免多一层淡出。
export function dismissBootScreen() {
  const screen = document.getElementById('boot-screen');
  if (!screen) return;
  if (performance.now() < 500) {
    screen.remove();
    return;
  }
  screen.classList.add('is-done');
  window.setTimeout(() => screen.remove(), bootFadeDuration);
}
