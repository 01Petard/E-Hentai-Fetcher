// [INPUT]: 使用视口、系统动效偏好和 theme.css 的液态材质配色。
// [OUTPUT]: 绘制缓慢拉伸的连续色流。
// [POS]: 首页、详情、订阅和调试入口共用的背景层。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

const frameInterval = 1000 / 25;
const {sin, max, min} = Math;

function paintLiquid(context, pixels, time, colors, aspect) {
  const {width, height, data} = pixels;
  const {deep, body, sheen} = colors;
  for (let row = 0, index = 0; row < height; row++) {
    const y = row / height - .5;
    const bend = y * 3.8 + time * .31;
    const twist = y * 6.4 - time * .21;
    const drift = y * 2.3 - time * .26;
    for (let column = 0; column < width; column++, index += 4) {
      const x = (column / width - .5) * aspect;
      // 在两个方向扭曲坐标，让宽幅色流缓慢拉伸、卷曲。
      const u = x + .33 * sin(2.5 * x + bend) + .13 * sin(twist - 3.1 * x);
      const v = y + .29 * sin(3.8 * x - drift) + .10 * sin(6.1 * u + twist);
      const flow = .64 * sin(3.8 * u + 3.3 * v + time * .24)
        + .36 * sin(5.2 * v - 2.8 * u - time * .19);
      const fold = .5 + .5 * sin(4.2 * u - 3.7 * v + time * .15);
      const depth = min(1, max(0, .46 + flow * .6));
      const strength = .16 + .83 * depth * depth * (3 - 2 * depth);
      const rim = max(0, 1 - Math.abs(flow - .15) * 2.6);
      const polish = rim * rim * (.10 + .70 * fold);
      const dark = (1 - strength) * (1 - polish);
      const tint = strength * (1 - polish);
      data[index] = deep[0] * dark + body[0] * tint + sheen[0] * polish;
      data[index + 1] = deep[1] * dark + body[1] * tint + sheen[1] * polish;
      data[index + 2] = deep[2] * dark + body[2] * tint + sheen[2] * polish;
      data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
}

export function startLiquidBackground() {
  const root = document.documentElement;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  canvas.className = 'liquid-background';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  let pixels;
  let aspect;
  let colors;
  let palette;
  let time = Math.random() * 40;
  let lastFrame = 0;
  let frameId = 0;

  function sampleColor(color) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data;
  }

  function nextFrame(now) {
    const elapsed = now - lastFrame;
    if (elapsed >= frameInterval - 3) {
      time += min(elapsed, 65) * .0014;
      paintLiquid(context, pixels, time, colors, aspect);
      lastFrame = now;
    }
    frameId = requestAnimationFrame(nextFrame);
  }

  function sync() {
    cancelAnimationFrame(frameId);
    const style = getComputedStyle(root);
    if (document.hidden || forcedColors.matches || Number(style.getPropertyValue('--ambient-alpha')) === 0) return;

    // 低分辨率只用于渐变色流，由浏览器平滑放大。
    const width = min(320, max(120, Math.round(root.clientWidth / 4)));
    const height = min(210, max(104, Math.round(root.clientHeight / 4)));
    aspect = min(1.55, max(.64, root.clientWidth / (root.clientHeight * 1.55)));
    if (!pixels || pixels.width !== width || pixels.height !== height) {
      canvas.width = width;
      canvas.height = height;
      pixels = context.createImageData(width, height);
    }

    const themePalette = root.dataset.theme + '/' + root.dataset.palette;
    if (palette !== themePalette) {
      colors = {
        deep: sampleColor(style.getPropertyValue('--liquid-deep')),
        body: sampleColor(style.getPropertyValue('--liquid-body')),
        sheen: sampleColor(style.getPropertyValue('--liquid-sheen'))
      };
      palette = themePalette;
    }
    paintLiquid(context, pixels, time, colors, aspect);
    if (!reducedMotion.matches) {
      lastFrame = performance.now();
      frameId = requestAnimationFrame(nextFrame);
    }
  }

  new MutationObserver(sync).observe(root, {attributes: true, attributeFilter: ['style', 'data-theme', 'data-palette']});
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('resize', sync);
  reducedMotion.addEventListener('change', sync);
  forcedColors.addEventListener('change', sync);
  sync();
}
