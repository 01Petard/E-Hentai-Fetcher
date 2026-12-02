// [INPUT]: 读取本地偏好与系统深浅色偏好。
// [OUTPUT]: 设置根元素的配色、外观、氛围强度和站内标识。
// [POS]: 运行时主题控制器，与 public/theme-init.js 的预渲染逻辑保持一致。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {ambientStrengthRange, preferencesKey} from './configuration.js';
import {defaultPalette, paletteOptions} from './palettes.js';

export const themeOptions = [
  {value: 'system', label: '跟随系统'},
  {value: 'light', label: '浅色'},
  {value: 'dark', label: '深色'},
  {value: 'immersive', label: '沉浸'},
];

export {ambientStrengthRange};
export const defaultAmbientStrength = 70;

export function normalizeTheme(value) {
  return themeOptions.some(option => option.value === value) ? value : 'system';
}

export function normalizeAmbientStrength(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return defaultAmbientStrength;
  return Math.min(ambientStrengthRange.max, Math.max(ambientStrengthRange.min, Math.round(number)));
}

export function readTheme(environment = globalThis) {
  try { return normalizeTheme(JSON.parse(environment.localStorage.getItem(preferencesKey))?.theme); }
  catch { return 'system'; }
}

export function readPalette(environment = globalThis) {
  try {
    const saved = JSON.parse(environment.localStorage.getItem(preferencesKey))?.palette;
    return paletteOptions.some(option => option.value === saved) ? saved : defaultPalette;
  } catch { return defaultPalette; }
}

export function readAmbientStrength(environment = globalThis) {
  try { return normalizeAmbientStrength(JSON.parse(environment.localStorage.getItem(preferencesKey))?.ambientStrength); }
  catch { return defaultAmbientStrength; }
}

// 沉浸模式沿用系统明暗作为语义色基准，由样式增强背景氛围。
export function resolveTheme(preference, systemDark) {
  const value = normalizeTheme(preference);
  if (value === 'immersive' || value === 'system') return systemDark ? 'dark' : 'light';
  return value;
}

export function resolveAppearance(preference, systemDark) {
  const value = normalizeTheme(preference);
  return value === 'immersive' ? 'immersive' : resolveTheme(value, systemDark);
}

export function createThemeController(environment) {
  const media = environment.matchMedia?.('(prefers-color-scheme: dark)');
  const subscribers = new Set();
  let preference = readTheme(environment);
  let palette = readPalette(environment);
  let ambientStrength = readAmbientStrength(environment);

  function apply() {
    const appearance = resolveAppearance(preference, media?.matches);
    const theme = resolveTheme(preference, media?.matches);
    const root = environment.document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = appearance;
    root.dataset.palette = palette;
    root.style.colorScheme = theme;
    root.style.setProperty('--ambient-alpha', String(ambientStrength / 100));
    const brandIcon = '/brand/' + palette + '.svg' + (theme === 'dark' ? '#dark' : '');
    root.style.setProperty('--brand-icon', 'url("' + brandIcon + '")');
    environment.document.querySelector('link[rel="icon"]')?.setAttribute('href', brandIcon);
    environment.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paletteOptions.find(option => option.value === palette)[theme]);
  }

  function notify() {
    for (const listener of subscribers) listener(preference, palette, ambientStrength);
  }

  function setPreference(value) {
    const next = normalizeTheme(value);
    if (next === preference) return;
    preference = next;
    apply();
    notify();
  }

  function setPalette(value) {
    const next = paletteOptions.some(option => option.value === value) ? value : defaultPalette;
    if (next === palette) return;
    palette = next;
    apply();
    notify();
  }

  function setAmbientStrength(value) {
    const next = normalizeAmbientStrength(value);
    if (next === ambientStrength) return;
    ambientStrength = next;
    apply();
    notify();
  }

  function onSystemChange() { if (preference === 'system' || preference === 'immersive') apply(); }
  function onStorage(event) {
    if (event.key !== preferencesKey && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== environment.localStorage) return; } catch { return; }
    const nextStrength = readAmbientStrength(environment);
    if (nextStrength !== ambientStrength) { ambientStrength = nextStrength; apply(); }
    setPreference(readTheme(environment));
    setPalette(readPalette(environment));
  }

  apply();
  media?.addEventListener('change', onSystemChange);
  environment.addEventListener('storage', onStorage);
  return {
    get preference() { return preference; },
    get palette() { return palette; },
    get ambientStrength() { return ambientStrength; },
    get appearance() { return resolveAppearance(preference, media?.matches); },
    setPreference,
    setPalette,
    setAmbientStrength,
    subscribe(listener) { subscribers.add(listener); return () => subscribers.delete(listener); },
    dispose() {
      media?.removeEventListener('change', onSystemChange);
      environment.removeEventListener('storage', onStorage);
      subscribers.clear();
    },
  };
}

let controller;
export function initializeTheme() {
  return controller ??= createThemeController(window);
}
