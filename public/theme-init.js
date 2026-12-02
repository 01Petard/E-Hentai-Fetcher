// Apply the saved skin, appearance and ambience before CSS and Vue load, including standalone pages.
(() => {
  let preference = 'system';
  let palette = 'graphite';
  let strength = 70;
  try {
    const saved = JSON.parse(localStorage.getItem('gallery-lens.preferences'));
    preference = saved?.theme;
    palette = saved?.palette;
    strength = saved?.ambientStrength;
  } catch { /* Use the system appearance and default skin. */ }
  if (!['system', 'light', 'dark', 'immersive'].includes(preference)) preference = 'system';
  const backgrounds = {
    graphite: ['#FAFBFC', '#101216'], classic: ['#E0DECE', '#21181A'], 'midnight-bloom': ['#FCFAFB', '#0E0E18'],
    'cotton-candy': ['#FAFCFC', '#180E13'], watermelon: ['#FCFAFA', '#180E0E'],
    peacock: ['#FAFCFC', '#0E1815'], 'electric-dream': ['#FAFCFC', '#0E1817'],
    'tropical-punch': ['#FCFCFA', '#18160E'], 'coral-reef': ['#FCFBFA', '#18110E'],
    'lilac-haze': ['#FBFAFC', '#120E18'], 'neon-citrus': ['#FCFCFA', '#17180E'],
    'aurora-night': ['#FAFCFB', '#0E0F18'],
  };
  if (!Object.hasOwn(backgrounds, palette)) palette = 'graphite';
  if (!Number.isFinite(strength)) strength = 70;
  strength = Math.min(100, Math.max(0, Math.round(strength)));
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const theme = preference === 'light' ? 'light' : preference === 'dark' ? 'dark' : (systemDark ? 'dark' : 'light');
  const appearance = preference === 'immersive' ? 'immersive' : theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.appearance = appearance;
  document.documentElement.dataset.palette = palette;
  document.documentElement.style.colorScheme = theme;
  document.documentElement.style.setProperty('--ambient-alpha', String(strength / 100));
  const brandIcon = '/brand/' + palette + '.svg' + (theme === 'dark' ? '#dark' : '');
  document.documentElement.style.setProperty('--brand-icon', 'url("' + brandIcon + '")');
  document.querySelector('link[rel="icon"]')?.setAttribute('href', brandIcon);
  // 首屏遮罩在样式表加载前就要正确取色，因此把页面底色再写成一个内联变量。
  document.documentElement.style.setProperty('--boot-bg', backgrounds[palette][theme === 'dark' ? 1 : 0]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backgrounds[palette][theme === 'dark' ? 1 : 0]);
})();
