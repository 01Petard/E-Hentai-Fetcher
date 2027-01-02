// [INPUT]: 读取控件的 data-tip、说明文本或图标按钮的无障碍名称。
// [OUTPUT]: enableTooltips 在悬停和键盘聚焦时显示单个提示。
// [POS]: 由浏览器入口安装。提示跟随当前对话框或全屏阅读器。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

export function enableTooltips() {
  const tip = document.createElement('div');
  tip.className = 'ui-tip';
  tip.setAttribute('popover', 'manual');
  tip.setAttribute('role', 'tooltip');
  let owner;
  let timer;
  let anchor;

  function hide() {
    clearTimeout(timer);
    tip.remove();
    owner = null;
    anchor = null;
  }

  function show(button, delay) {
    hide();
    const hint = button.closest('.setting-hint')?.querySelector('.sr-only');
    const label = button.dataset.tip || hint?.textContent || (!button.textContent.trim() && button.getAttribute('aria-label'));
    if (!label || button.disabled) return;
    owner = button;
    timer = setTimeout(() => {
      if (!button.isConnected || !button.getClientRects().length) return hide();
      const bounds = button.getBoundingClientRect();
      anchor = bounds;
      tip.textContent = label;
      (button.closest('dialog[open], :fullscreen') || document.body).append(tip);
      tip.showPopover?.();
      const left = bounds.left + (bounds.width - tip.offsetWidth) / 2;
      const top = bounds.top - tip.offsetHeight - 8;
      tip.style.left = Math.max(8, Math.min(left, innerWidth - tip.offsetWidth - 8)) + 'px';
      tip.style.top = (top < 8 ? Math.min(bounds.bottom + 8, innerHeight - tip.offsetHeight - 8) : top) + 'px';
    }, delay);
  }

  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const button = event.target.closest('button, [data-tip]');
    if (button && button !== owner) show(button, 400);
  });
  document.addEventListener('pointerout', event => {
    if (owner?.contains(event.target) && !owner.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible, .setting-hint button, .hint-icon')) {
      const control = event.target.closest('button, [data-tip]');
      if (control) show(control, 100);
    }
  });
  document.addEventListener('click', event => {
    const hint = event.target.closest('.setting-hint button, .hint-icon');
    if (hint) show(hint, 0);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); }, true);
  // 聚焦控件也会触发滚动。仅当提示显示后锚点移动时关闭。
  window.addEventListener('scroll', () => {
    if (!anchor) return;
    const bounds = owner.getBoundingClientRect();
    if (bounds.top !== anchor.top || bounds.left !== anchor.left) hide();
  }, true);
  for (const name of ['resize', 'pointerdown', 'focusout', 'close', 'fullscreenchange']) {
    window.addEventListener(name, hide, true);
  }
}
